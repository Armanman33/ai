import { Router } from 'express';
import { z } from 'zod';
import { CONFIG } from '../../config.js';
import { writeAdminAudit } from '../../admin/adminAudit.js';
import { requirePermission } from '../../middleware/adminAuth.js';
import { AppError } from '../../utils/errors.js';
import { ctxOf, parseBody } from './helpers.js';

export const rahbarAdminRouter = Router();

// مدیریت باربری‌ها و کیف‌پول ره‌بار ۲ فقط برای مدیر اصلی (Super Admin)
rahbarAdminRouter.use(requirePermission('operators.manage'));

const ActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create_tenant'),
    name: z.string().trim().min(2).max(120),
    slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,40}$/),
    supportPhone: z.string().trim().max(32).optional().nullable(),
    initialCreditToman: z.coerce.number().int().min(0).max(500_000_000).default(2_000_000),
    pricePerShipmentToman: z.coerce.number().int().min(0).max(1_000_000).default(3_000),
  }),
  z.object({
    action: z.literal('topup'),
    tenantId: z.string().uuid(),
    amountToman: z.coerce.number().int().min(1000).max(500_000_000),
    note: z.string().trim().max(160).optional(),
  }),
  z.object({
    action: z.literal('update_tenant'),
    tenantId: z.string().uuid(),
    name: z.string().trim().min(2).max(120),
    supportPhone: z.string().trim().max(32).optional().nullable(),
    pricePerShipmentToman: z.coerce.number().int().min(0).max(1_000_000),
    smsEnabled: z.boolean(),
  }),
  z.object({
    action: z.literal('rotate_api_key'),
    tenantId: z.string().uuid(),
    revokeOld: z.boolean().default(true),
    label: z.string().trim().min(2).max(80).optional(),
  }),
  z.object({
    action: z.literal('toggle_status'),
    tenantId: z.string().uuid(),
  }),
  z.object({
    action: z.literal('delete_tenant'),
    tenantId: z.string().uuid(),
    confirmSlug: z.string().trim().min(2).max(40),
  }),
  z.object({
    action: z.literal('flush_sms'),
  }),
]);

rahbarAdminRouter.get('/overview', async (_req, res) => {
  if (!CONFIG.RAHBAR_OWNER_SECRET) {
    res.json({
      ok: true,
      available: false,
      reason: 'متغیر RAHBAR_OWNER_SECRET در تنظیمات سرور تنظیم نشده است.',
      publicUrl: CONFIG.RAHBAR_PUBLIC_URL,
    });
    return;
  }

  try {
    const upstream = await fetch(`${CONFIG.RAHBAR_INTERNAL_URL}/api/admin/overview`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-Rahbar-Owner-Secret': CONFIG.RAHBAR_OWNER_SECRET,
      },
      signal: AbortSignal.timeout(4000),
    });
    const json = (await upstream.json().catch(() => null)) as { ok?: boolean; data?: unknown; error?: string } | null;
    if (!upstream.ok || !json?.ok) {
      res.json({
        ok: true,
        available: false,
        reason: json?.error || `پاسخ نامعتبر از سرویس ره‌بار (HTTP ${upstream.status})`,
        publicUrl: CONFIG.RAHBAR_PUBLIC_URL,
      });
      return;
    }

    res.json({
      ok: true,
      available: true,
      publicUrl: CONFIG.RAHBAR_PUBLIC_URL,
      data: json.data,
    });
  } catch {
    res.json({
      ok: true,
      available: false,
      reason: 'ارتباط با سرویس مستقل ره‌بار برقرار نشد.',
      publicUrl: CONFIG.RAHBAR_PUBLIC_URL,
    });
  }
});

rahbarAdminRouter.post('/action', async (req, res) => {
  if (!CONFIG.RAHBAR_OWNER_SECRET) {
    throw new AppError(503, 'کلید اتصال داخلی ره‌بار تنظیم نشده است.', 'RAHBAR_NOT_CONFIGURED');
  }

  const body = parseBody(ActionSchema, req.body);

  let upstream: Response;
  try {
    upstream = await fetch(`${CONFIG.RAHBAR_INTERNAL_URL}/api/admin/overview`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Rahbar-Owner-Secret': CONFIG.RAHBAR_OWNER_SECRET,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(6000),
    });
  } catch {
    throw new AppError(502, 'ارتباط با سرویس ره‌بار برقرار نشد.', 'RAHBAR_UNREACHABLE');
  }

  const json = (await upstream.json().catch(() => null)) as Record<string, unknown> | null;
  if (!upstream.ok || !json?.ok) {
    throw new AppError(
      upstream.status >= 400 && upstream.status < 500 ? upstream.status : 502,
      String(json?.error || 'عملیات در سرویس ره‌بار ناموفق بود.'),
      'RAHBAR_ACTION_FAILED'
    );
  }

  // ثبت در Audit Log چی‌کجا (هرگز کلید API خام در لاگ ذخیره نمی‌شود)
  writeAdminAudit({
    ctx: ctxOf(req),
    action: `rahbar.${body.action}`,
    entityType: 'rahbar_tenant',
    entityId: 'tenantId' in body ? body.tenantId : String(json.slug || 'system'),
    details:
      body.action === 'create_tenant'
        ? { name: body.name, slug: body.slug, initialCreditToman: body.initialCreditToman }
        : body.action === 'topup'
          ? { amountToman: body.amountToman, note: body.note }
          : body.action === 'update_tenant'
            ? { name: body.name, pricePerShipmentToman: body.pricePerShipmentToman, smsEnabled: body.smsEnabled }
            : body.action === 'rotate_api_key'
              ? { revokeOld: body.revokeOld, label: body.label }
              : body.action === 'delete_tenant'
                ? { confirmSlug: body.confirmSlug }
                : { action: body.action },
  });

  res.json(json);
});

import { Router } from 'express';
import { z } from 'zod';
import {
  createAdmin,
  getAdminById,
  listAdmins,
  listAdminSessions,
  revokeAllSessions,
  setAdminPassword,
  updateAdmin,
} from '../../admin/adminAccounts.js';
import { writeAdminAudit } from '../../admin/adminAudit.js';
import { ALL_PERMISSIONS, ROLES, ROLE_LABELS, ROLE_PERMISSIONS, SUPER_ONLY_PERMISSIONS } from '../../admin/permissions.js';
import { requirePermission, requireRecentAuth } from '../../middleware/adminAuth.js';
import { AppError } from '../../utils/errors.js';
import { ctxOf, parseBody } from './helpers.js';

export const operatorsRouter = Router();

// مدیریت مدیران فقط برای Super Admin و همیشه با تأیید مجدد رمز
operatorsRouter.use(requirePermission('operators.manage'));

operatorsRouter.get('/catalog', (_req, res) => {
  res.json({
    ok: true,
    roles: ROLES.map((r) => ({ id: r, label: ROLE_LABELS[r], permissions: ROLE_PERMISSIONS[r] })),
    permissions: ALL_PERMISSIONS,
    superOnly: SUPER_ONLY_PERMISSIONS,
  });
});

operatorsRouter.get('/', (_req, res) => {
  res.json({ ok: true, admins: listAdmins() });
});

const createSchema = z.object({
  username: z.string().trim().min(3).max(32),
  displayName: z.string().trim().min(2).max(60),
  password: z.string().min(1).max(200),
  role: z.enum(ROLES),
  extraPermissions: z.array(z.string()).max(40).optional(),
});

operatorsRouter.post('/', requireRecentAuth, async (req, res) => {
  const body = parseBody(createSchema, req.body);
  const admin = await createAdmin({
    username: body.username,
    displayName: body.displayName,
    password: body.password,
    role: body.role,
    extraPermissions: body.extraPermissions,
    createdBy: req.admin!.id,
    mustChangePassword: true,
  });
  writeAdminAudit({
    ctx: ctxOf(req),
    action: 'operator.created',
    entityType: 'admin',
    entityId: admin.id,
    details: { username: admin.username, role: admin.role },
  });
  res.status(201).json({ ok: true, admin });
});

const patchSchema = z.object({
  role: z.enum(ROLES).optional(),
  extraPermissions: z.array(z.string()).max(40).optional(),
  isActive: z.boolean().optional(),
  displayName: z.string().trim().min(2).max(60).optional(),
  reason: z.string().trim().max(200).optional(),
});

operatorsRouter.patch('/:id', requireRecentAuth, (req, res) => {
  const body = parseBody(patchSchema, req.body);
  const id = String(req.params.id);
  const before = getAdminById(id);
  if (!before) throw new AppError(404, 'حساب مدیر یافت نشد.', 'NOT_FOUND');
  if (body.isActive === false && !(body.reason && body.reason.length >= 5)) {
    throw new AppError(400, 'برای غیرفعال‌سازی، دلیل الزامی است (حداقل ۵ نویسه).', 'REASON_REQUIRED');
  }
  const admin = updateAdmin(req.admin!.id, id, body);
  writeAdminAudit({
    ctx: ctxOf(req),
    action: 'operator.updated',
    entityType: 'admin',
    entityId: id,
    details: {
      username: admin.username,
      roleFrom: before.role,
      roleTo: admin.role,
      activeFrom: before.isActive,
      activeTo: admin.isActive,
      extraPermissions: admin.extraPermissions,
      reason: body.reason,
    },
  });
  res.json({ ok: true, admin });
});

const resetSchema = z.object({ newPassword: z.string().min(1).max(200) });

operatorsRouter.post('/:id/reset-password', requireRecentAuth, async (req, res) => {
  const body = parseBody(resetSchema, req.body);
  const id = String(req.params.id);
  if (id === req.admin!.id) throw new AppError(400, 'برای تغییر رمز خودتان از «تغییر رمز عبور» استفاده کنید.', 'SELF_MODIFY');
  await setAdminPassword(id, body.newPassword, true);
  writeAdminAudit({ ctx: ctxOf(req), action: 'operator.password_reset', entityType: 'admin', entityId: id });
  res.json({ ok: true });
});

operatorsRouter.get('/:id/sessions', (req, res) => {
  res.json({ ok: true, sessions: listAdminSessions(String(req.params.id)) });
});

operatorsRouter.post('/:id/revoke-sessions', requireRecentAuth, (req, res) => {
  const id = String(req.params.id);
  const count = revokeAllSessions(id, id === req.admin!.id ? req.admin!.sessionHash : undefined);
  writeAdminAudit({ ctx: ctxOf(req), action: 'operator.sessions_revoked', entityType: 'admin', entityId: id, details: { count } });
  res.json({ ok: true, count });
});

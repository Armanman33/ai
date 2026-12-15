import { Router } from 'express';
import { requirePermission } from '../../middleware/adminAuth.js';
import { writeAdminAudit } from '../../admin/adminAudit.js';
import { toCsv } from '../../admin/csv.js';
import type { Permission } from '../../admin/permissions.js';
import { exportAlerts } from '../../admin/services/alerts.js';
import { exportItems } from '../../admin/services/items.js';
import { exportAdminAudit, listAdminAudit, listSystemEvents } from '../../admin/services/logs.js';
import { exportReports } from '../../admin/services/reports.js';
import { globalSearch } from '../../admin/services/search.js';
import { getAnalytics, getDashboard } from '../../admin/services/stats.js';
import { getEffectiveSettings, getSystemHealth } from '../../admin/services/system.js';
import { exportUsers } from '../../admin/services/users.js';
import { AppError } from '../../utils/errors.js';
import { createRateLimiter } from '../../utils/rateLimit.js';
import { ctxOf, q } from './helpers.js';

export const insightsRouter = Router();

insightsRouter.get('/dashboard', requirePermission('dashboard.view'), (req, res) => {
  res.json(getDashboard(q(req).days, q(req).includeDemo === '1'));
});

insightsRouter.get('/analytics', requirePermission('analytics.view'), (req, res) => {
  res.json(getAnalytics(q(req)));
});

insightsRouter.get('/search', (req, res) => {
  res.json({ ok: true, hits: globalSearch(q(req).q, req.admin!.permissions) });
});

insightsRouter.get('/audit', requirePermission('audit.view'), (req, res) => {
  res.json(listAdminAudit(q(req)));
});

insightsRouter.get('/audit/system-events', requirePermission('audit.view'), (req, res) => {
  res.json(listSystemEvents(q(req)));
});

insightsRouter.get('/system/health', requirePermission('system.view'), (_req, res) => {
  res.json(getSystemHealth());
});

insightsRouter.get('/system/settings', requirePermission('system.view'), (_req, res) => {
  res.json(getEffectiveSettings());
});

// ------------------------------ خروجی CSV ------------------------------
// فقط ستون‌های مجاز و غیرحساس؛ شماره تلفن، پاسخ‌های محرمانه و کدهای تحویل در هیچ خروجی‌ای نیست.
const exportLimiter = createRateLimiter({
  keyPrefix: 'admin-export',
  windowMs: 10 * 60 * 1000,
  max: 20,
  keyFn: (req) => req.admin?.id ?? req.ip ?? 'unknown',
  message: 'تعداد درخواست‌های خروجی بیش از حد مجاز است.',
});

interface ExportDef {
  need: Permission;
  columns: { key: string; label: string }[];
  rows: (query: Record<string, unknown>, adminId: string) => Record<string, unknown>[];
}

const EXPORTS: Record<string, ExportDef> = {
  users: {
    need: 'users.view',
    columns: [
      { key: 'id', label: 'شناسه' },
      { key: 'displayName', label: 'نام' },
      { key: 'createdAt', label: 'تاریخ ثبت‌نام' },
      { key: 'status', label: 'وضعیت' },
      { key: 'itemsCount', label: 'تعداد آگهی' },
      { key: 'alertsCount', label: 'تعداد هشدار' },
      { key: 'reportsReceived', label: 'گزارش دریافتی' },
      { key: 'lastLoginAt', label: 'آخرین ورود' },
    ],
    rows: (query) => exportUsers(query),
  },
  items: {
    need: 'items.view',
    columns: [
      { key: 'id', label: 'شناسه' },
      { key: 'title', label: 'عنوان' },
      { key: 'category', label: 'دسته‌بندی' },
      { key: 'status', label: 'وضعیت' },
      { key: 'areaName', label: 'منطقه' },
      { key: 'finderName', label: 'ثبت‌کننده' },
      { key: 'createdAt', label: 'تاریخ ثبت' },
      { key: 'expiresAt', label: 'تاریخ انقضا' },
      { key: 'reportsCount', label: 'تعداد گزارش' },
      { key: 'claimsCount', label: 'تعداد ادعا' },
    ],
    rows: (query) => exportItems(query),
  },
  alerts: {
    need: 'alerts.view',
    columns: [
      { key: 'id', label: 'شناسه' },
      { key: 'title', label: 'عنوان' },
      { key: 'category', label: 'دسته‌بندی' },
      { key: 'status', label: 'وضعیت' },
      { key: 'areaName', label: 'منطقه' },
      { key: 'radiusMeters', label: 'شعاع (متر)' },
      { key: 'createdAt', label: 'تاریخ ثبت' },
      { key: 'expiresAt', label: 'تاریخ انقضا' },
      { key: 'matchesCount', label: 'تعداد تطبیق' },
    ],
    rows: (query) => exportAlerts(query),
  },
  reports: {
    need: 'reports.view',
    columns: [
      { key: 'id', label: 'شناسه' },
      { key: 'reason', label: 'دلیل' },
      { key: 'stage', label: 'وضعیت' },
      { key: 'itemId', label: 'شناسه آگهی' },
      { key: 'itemTitle', label: 'عنوان آگهی' },
      { key: 'reporterName', label: 'گزارش‌دهنده' },
      { key: 'reportedUserName', label: 'کاربر مورد گزارش' },
      { key: 'assignedTo', label: 'مسئول' },
      { key: 'createdAt', label: 'تاریخ ثبت' },
    ],
    rows: (query, adminId) => exportReports(query, adminId),
  },
  audit: {
    need: 'audit.view',
    columns: [
      { key: 'createdAt', label: 'زمان' },
      { key: 'adminUsername', label: 'مدیر' },
      { key: 'action', label: 'عملیات' },
      { key: 'entityType', label: 'نوع موجودیت' },
      { key: 'entityId', label: 'شناسه موجودیت' },
      { key: 'result', label: 'نتیجه' },
      { key: 'details', label: 'جزئیات' },
    ],
    rows: (query) => exportAdminAudit(query),
  },
};

insightsRouter.get('/export/:kind', requirePermission('export.run'), exportLimiter, (req, res) => {
  const def = EXPORTS[String(req.params.kind)];
  if (!def) throw new AppError(404, 'نوع خروجی معتبر نیست.', 'NOT_FOUND');
  if (!req.admin!.permissions.has(def.need)) {
    writeAdminAudit({ ctx: ctxOf(req), action: 'access.denied', result: 'denied', details: { path: req.originalUrl.split('?')[0], missing: [def.need] } });
    throw new AppError(403, 'شما به این بخش دسترسی ندارید.', 'FORBIDDEN');
  }
  const rows = def.rows(q(req), req.admin!.id);
  writeAdminAudit({ ctx: ctxOf(req), action: 'export.csv', entityType: String(req.params.kind), details: { rows: rows.length } });
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="chikoja-${String(req.params.kind)}-${stamp}.csv"`);
  res.send(toCsv(def.columns, rows));
});

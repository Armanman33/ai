import { getDb, nowIso, runInTransaction } from '../../db/database.js';
import { AppError } from '../../utils/errors.js';
import { writeAdminAudit, type AuditContext } from '../adminAudit.js';
import {
  WhereBuilder,
  buildPage,
  isoDate,
  likePattern,
  maskPhone,
  oneOf,
  parsePaging,
  requireReason,
  str,
  type Paged,
} from '../queryUtils.js';
import { adminHistory, listNotes } from './notes.js';

const SORTABLE = {
  createdAt: 'u.created_at',
  name: 'u.display_name',
  items: 'items_count',
  reports: 'reports_received',
  lastLogin: 'last_login_at',
};

export interface UserListRow {
  id: string;
  displayName: string;
  phone: string; // همیشه ماسک‌شده در لیست
  createdAt: string;
  isSuspended: boolean;
  isDemo: boolean;
  suspensionReason: string | null;
  itemsCount: number;
  alertsCount: number;
  reportsReceived: number;
  lastLoginAt: string | null;
}

export function listUsers(query: Record<string, unknown>, canSearchPhone: boolean): Paged<UserListRow> {
  const p = parsePaging(query, SORTABLE, 'createdAt');
  const w = new WhereBuilder();
  const q = str(query.q, 60);
  if (q) {
    const digits = q.replace(/\D/g, '');
    if (canSearchPhone && digits.length >= 4 && digits.length === q.length) {
      w.add(`(u.phone LIKE ? ESCAPE '\\' OR u.id LIKE ? ESCAPE '\\')`, likePattern(digits), likePattern(q));
    } else {
      w.add(`(u.display_name LIKE ? ESCAPE '\\' OR u.id LIKE ? ESCAPE '\\')`, likePattern(q), likePattern(q));
    }
  }
  const status = oneOf(query.status, ['active', 'suspended', 'demo'] as const);
  if (status === 'active') w.add('u.is_suspended = 0');
  if (status === 'suspended') w.add('u.is_suspended = 1');
  if (status === 'demo') w.add('u.is_demo = 1');
  const from = isoDate(query.from);
  const to = isoDate(query.to);
  if (from) w.add('u.created_at >= ?', from);
  if (to) w.add('u.created_at <= ?', to);
  if (query.reported === '1') w.add('EXISTS (SELECT 1 FROM reports r WHERE r.reported_user_id = u.id)');

  const db = getDb();
  const total = (db.prepare(`SELECT COUNT(*) AS c FROM users u ${w.sql}`).get(...w.params) as unknown as { c: number }).c;
  const rows = db
    .prepare(
      `SELECT u.id, u.display_name, u.phone, u.created_at, u.is_suspended, u.is_demo, u.suspension_reason,
              (SELECT COUNT(*) FROM found_items fi WHERE fi.finder_id = u.id) AS items_count,
              (SELECT COUNT(*) FROM lost_alerts la WHERE la.user_id = u.id) AS alerts_count,
              (SELECT COUNT(*) FROM reports r WHERE r.reported_user_id = u.id) AS reports_received,
              (SELECT MAX(s.created_at) FROM sessions s WHERE s.user_id = u.id) AS last_login_at
       FROM users u ${w.sql}
       ORDER BY ${p.orderBy} LIMIT ? OFFSET ?`
    )
    .all(...w.params, p.pageSize, p.offset) as unknown as {
    id: string;
    display_name: string;
    phone: string;
    created_at: string;
    is_suspended: number;
    is_demo: number;
    suspension_reason: string | null;
    items_count: number;
    alerts_count: number;
    reports_received: number;
    last_login_at: string | null;
  }[];

  return buildPage(
    rows.map((r) => ({
      id: r.id,
      displayName: r.display_name,
      phone: maskPhone(r.phone),
      createdAt: r.created_at,
      isSuspended: Boolean(r.is_suspended),
      isDemo: Boolean(r.is_demo),
      suspensionReason: r.suspension_reason,
      itemsCount: r.items_count,
      alertsCount: r.alerts_count,
      reportsReceived: r.reports_received,
      lastLoginAt: r.last_login_at,
    })),
    total,
    p
  );
}

export function getUserDetail(id: string) {
  const db = getDb();
  const u = db
    .prepare(
      `SELECT id, phone, display_name, notifications_enabled, is_demo, is_suspended, suspension_reason,
              suspended_at, suspended_by, created_at, updated_at
       FROM users WHERE id = ?`
    )
    .get(id) as unknown as
    | {
        id: string;
        phone: string;
        display_name: string;
        notifications_enabled: number;
        is_demo: number;
        is_suspended: number;
        suspension_reason: string | null;
        suspended_at: string | null;
        suspended_by: string | null;
        created_at: string;
        updated_at: string;
      }
    | undefined;
  if (!u) throw new AppError(404, 'کاربر یافت نشد.', 'NOT_FOUND');

  const count = (sql: string) => (db.prepare(sql).get(id) as unknown as { c: number }).c;
  const items = db
    .prepare(
      `SELECT fi.id, fi.title, fi.category, fi.status, fi.created_at,
              (SELECT COUNT(*) FROM reports r WHERE r.item_id = fi.id) AS reports_count
       FROM found_items fi WHERE fi.finder_id = ? ORDER BY fi.created_at DESC LIMIT 20`
    )
    .all(id) as unknown as { id: string; title: string; category: string; status: string; created_at: string; reports_count: number }[];
  const alerts = db
    .prepare(`SELECT id, title, category, status, created_at FROM lost_alerts WHERE user_id = ? ORDER BY created_at DESC LIMIT 10`)
    .all(id) as unknown as { id: string; title: string; category: string; status: string; created_at: string }[];
  const reportsReceived = db
    .prepare(
      `SELECT r.id, r.reason, r.status, r.resolution, r.created_at, fi.title AS item_title
       FROM reports r LEFT JOIN found_items fi ON fi.id = r.item_id
       WHERE r.reported_user_id = ? ORDER BY r.created_at DESC LIMIT 20`
    )
    .all(id) as unknown as {
    id: string;
    reason: string;
    status: string;
    resolution: string | null;
    created_at: string;
    item_title: string | null;
  }[];

  return {
    id: u.id,
    displayName: u.display_name,
    phone: maskPhone(u.phone),
    notificationsEnabled: Boolean(u.notifications_enabled),
    isDemo: Boolean(u.is_demo),
    isSuspended: Boolean(u.is_suspended),
    suspensionReason: u.suspension_reason,
    suspendedAt: u.suspended_at,
    suspendedBy: u.suspended_by,
    createdAt: u.created_at,
    lastLoginAt: (
      db.prepare(`SELECT MAX(created_at) AS m FROM sessions WHERE user_id = ?`).get(id) as unknown as { m: string | null }
    ).m,
    counts: {
      items: count(`SELECT COUNT(*) AS c FROM found_items WHERE finder_id = ?`),
      alerts: count(`SELECT COUNT(*) AS c FROM lost_alerts WHERE user_id = ?`),
      claimsAsClaimant: count(`SELECT COUNT(*) AS c FROM ownership_claims WHERE loser_id = ?`),
      claimsAsFinder: count(`SELECT COUNT(*) AS c FROM ownership_claims WHERE finder_id = ?`),
      reportsReceived: count(`SELECT COUNT(*) AS c FROM reports WHERE reported_user_id = ?`),
      reportsMade: count(`SELECT COUNT(*) AS c FROM reports WHERE reporter_id = ?`),
      blockedByOthers: count(`SELECT COUNT(*) AS c FROM user_blocks WHERE blocked_id = ?`),
    },
    items: items.map((i) => ({
      id: i.id,
      title: i.title,
      category: i.category,
      status: i.status,
      createdAt: i.created_at,
      reportsCount: i.reports_count,
    })),
    alerts: alerts.map((a) => ({ id: a.id, title: a.title, category: a.category, status: a.status, createdAt: a.created_at })),
    reportsReceived: reportsReceived.map((r) => ({
      id: r.id,
      reason: r.reason,
      status: r.status,
      resolution: r.resolution,
      createdAt: r.created_at,
      itemTitle: r.item_title,
    })),
    notes: listNotes('user', id),
    history: adminHistory('user', id),
  };
}

/** نمایش شماره‌ی کامل؛ فقط با مجوز users.view_pii و تأیید مجدد رمز، و همیشه در Audit Log ثبت می‌شود */
export function revealUserPhone(ctx: AuditContext, id: string, reason: unknown): string {
  const why = requireReason(reason, 5, 200);
  const row = getDb().prepare(`SELECT phone FROM users WHERE id = ?`).get(id) as unknown as { phone: string } | undefined;
  if (!row) throw new AppError(404, 'کاربر یافت نشد.', 'NOT_FOUND');
  writeAdminAudit({ ctx, action: 'user.phone_revealed', entityType: 'user', entityId: id, details: { reason: why } });
  return row.phone;
}

/** نسخه‌ی بدون تراکنش؛ برای استفاده داخل تراکنش‌های بزرگ‌تر (مثلاً بستن گزارش با اقدام روی کاربر) */
export function suspendUserTx(ctx: AuditContext, id: string, why: string): void {
  const db = getDb();
  const u = db.prepare(`SELECT id, is_suspended FROM users WHERE id = ?`).get(id) as unknown as
    | { id: string; is_suspended: number }
    | undefined;
  if (!u) throw new AppError(404, 'کاربر یافت نشد.', 'NOT_FOUND');
  if (u.is_suspended) throw new AppError(409, 'این کاربر قبلاً مسدود شده است.', 'ALREADY_SUSPENDED');
  const now = nowIso();
  db.prepare(
    `UPDATE users SET is_suspended = 1, suspension_reason = ?, suspended_at = ?, suspended_by = ?, updated_at = ? WHERE id = ?`
  ).run(why, now, ctx.adminId, now, id);
  // نشست‌های فعال کاربر بسته می‌شود تا مسدودی فوراً اعمال شود
  db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(id);
  writeAdminAudit({ ctx, action: 'user.suspended', entityType: 'user', entityId: id, details: { reason: why } });
}

export function suspendUser(ctx: AuditContext, id: string, reason: unknown): void {
  const why = requireReason(reason);
  runInTransaction(() => suspendUserTx(ctx, id, why));
}

export function unsuspendUser(ctx: AuditContext, id: string, reason: unknown): void {
  const why = requireReason(reason);
  runInTransaction((db) => {
    const u = db.prepare(`SELECT id, is_suspended FROM users WHERE id = ?`).get(id) as unknown as
      | { id: string; is_suspended: number }
      | undefined;
    if (!u) throw new AppError(404, 'کاربر یافت نشد.', 'NOT_FOUND');
    if (!u.is_suspended) throw new AppError(409, 'این کاربر مسدود نیست.', 'NOT_SUSPENDED');
    db.prepare(
      `UPDATE users SET is_suspended = 0, suspension_reason = NULL, suspended_at = NULL, suspended_by = NULL, updated_at = ? WHERE id = ?`
    ).run(nowIso(), id);
    writeAdminAudit({ ctx, action: 'user.unsuspended', entityType: 'user', entityId: id, details: { reason: why } });
  });
}

/** خروجی CSV کاربران: بدون شماره تلفن */
export function exportUsers(query: Record<string, unknown>): Record<string, unknown>[] {
  const all = listUsers({ ...query, page: 1, pageSize: 100 }, false);
  const rows: Record<string, unknown>[] = [];
  const pages = Math.min(all.pageCount, 100);
  for (let page = 1; page <= pages; page++) {
    const chunk = page === 1 ? all : listUsers({ ...query, page, pageSize: 100 }, false);
    for (const u of chunk.items) {
      rows.push({
        id: u.id,
        displayName: u.displayName,
        createdAt: u.createdAt,
        status: u.isSuspended ? 'suspended' : 'active',
        itemsCount: u.itemsCount,
        alertsCount: u.alertsCount,
        reportsReceived: u.reportsReceived,
        lastLoginAt: u.lastLoginAt,
      });
    }
  }
  return rows;
}

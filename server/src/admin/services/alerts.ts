import { CONFIG } from '../../config.js';
import { addDaysIso, getDb, nowIso, runInTransaction } from '../../db/database.js';
import { logStatusChange } from '../../services/auditService.js';
import { createNotification } from '../../services/notificationService.js';
import { AppError } from '../../utils/errors.js';
import { writeAdminAudit, type AuditContext } from '../adminAudit.js';
import { WhereBuilder, buildPage, isoDate, likePattern, oneOf, parsePaging, requireReason, str, type Paged } from '../queryUtils.js';
import { CATEGORY_IDS } from './items.js';
import { adminHistory, listNotes } from './notes.js';

const ALERT_STATUSES = ['active', 'expired', 'resolved'] as const;
const SORT = { createdAt: 'la.created_at', expiresAt: 'la.expires_at', status: 'la.status', matches: 'matches_count' };

interface AlertRow {
  id: string;
  user_id: string;
  user_name: string;
  title: string;
  category: string;
  area_name: string;
  radius_meters: number;
  lost_date: string;
  status: string;
  expires_at: string;
  relist_count: number;
  is_demo: number;
  created_at: string;
  matches_count: number;
}

// «تطبیق» یعنی اعلان similar_item_found که برای همین هشدار ساخته شده است (metadata.alertId)
const SELECT = `
  SELECT la.id, la.user_id, u.display_name AS user_name, la.title, la.category, la.area_name, la.radius_meters,
         la.lost_date, la.status, la.expires_at, la.relist_count, la.is_demo, la.created_at,
         (SELECT COUNT(*) FROM notifications n
            WHERE n.type = 'similar_item_found' AND json_extract(n.metadata_json, '$.alertId') = la.id) AS matches_count
  FROM lost_alerts la JOIN users u ON u.id = la.user_id`;

function mapRow(r: AlertRow) {
  return {
    id: r.id,
    userId: r.user_id,
    userName: r.user_name,
    title: r.title,
    category: r.category,
    areaName: r.area_name,
    radiusMeters: r.radius_meters,
    lostDate: r.lost_date,
    status: r.status,
    expiresAt: r.expires_at,
    relistCount: r.relist_count,
    isDemo: Boolean(r.is_demo),
    createdAt: r.created_at,
    matchesCount: r.matches_count,
  };
}

function filters(query: Record<string, unknown>): WhereBuilder {
  const w = new WhereBuilder();
  const status = oneOf(query.status, ALERT_STATUSES);
  if (status) w.add('la.status = ?', status);
  const category = oneOf(query.category, CATEGORY_IDS);
  if (category) w.add('la.category = ?', category);
  const q = str(query.q, 80);
  if (q) w.add(`(la.title LIKE ? ESCAPE '\\' OR la.id LIKE ? ESCAPE '\\')`, likePattern(q), likePattern(q));
  const userId = str(query.userId, 60);
  if (userId) w.add('la.user_id = ?', userId);
  const from = isoDate(query.from);
  const to = isoDate(query.to);
  if (from) w.add('la.created_at >= ?', from);
  if (to) w.add('la.created_at <= ?', to);
  return w;
}

export function listAlerts(query: Record<string, unknown>): Paged<ReturnType<typeof mapRow>> {
  const p = parsePaging(query, SORT, 'createdAt');
  const w = filters(query);
  const db = getDb();
  const total = (db.prepare(`SELECT COUNT(*) AS c FROM lost_alerts la ${w.sql}`).get(...w.params) as unknown as { c: number }).c;
  const rows = db
    .prepare(`${SELECT} ${w.sql} ORDER BY ${p.orderBy} LIMIT ? OFFSET ?`)
    .all(...w.params, p.pageSize, p.offset) as unknown as AlertRow[];
  return buildPage(rows.map(mapRow), total, p);
}

export function exportAlerts(query: Record<string, unknown>): Record<string, unknown>[] {
  const w = filters(query);
  const rows = getDb()
    .prepare(`${SELECT} ${w.sql} ORDER BY la.created_at DESC LIMIT 10000`)
    .all(...w.params) as unknown as AlertRow[];
  return rows.map((r) => ({ ...mapRow(r) }));
}

export function getAlertDetail(id: string) {
  const db = getDb();
  const row = db.prepare(`${SELECT} WHERE la.id = ?`).get(id) as unknown as AlertRow | undefined;
  if (!row) throw new AppError(404, 'هشدار یافت نشد.', 'NOT_FOUND');
  const notified = db
    .prepare(
      `SELECT COUNT(*) AS total, SUM(is_read) AS read_count FROM notifications
       WHERE type = 'similar_item_found' AND json_extract(metadata_json, '$.alertId') = ?`
    )
    .get(id) as unknown as { total: number; read_count: number | null };
  const history = db
    .prepare(
      `SELECT actor_role, from_status, to_status, note, created_at FROM audit_logs
       WHERE entity_type = 'alert' AND entity_id = ? ORDER BY created_at DESC LIMIT 50`
    )
    .all(id) as unknown as { actor_role: string; from_status: string | null; to_status: string; note: string; created_at: string }[];
  return {
    ...mapRow(row),
    notificationsSent: notified.total,
    notificationsRead: notified.read_count ?? 0,
    // پرداخت: در سامانه هنوز درگاه یا تراکنشی وجود ندارد، پس وضعیت پرداخت واقعی هم وجود ندارد
    paymentStatus: 'not_available' as const,
    statusHistory: history.map((h) => ({
      actorRole: h.actor_role,
      fromStatus: h.from_status,
      toStatus: h.to_status,
      note: h.note,
      createdAt: h.created_at,
    })),
    notes: listNotes('alert', id),
    adminHistory: adminHistory('alert', id),
  };
}

export function cancelAlert(ctx: AuditContext, id: string, reason: unknown): void {
  const why = requireReason(reason);
  runInTransaction((db) => {
    const a = db.prepare(`SELECT id, status FROM lost_alerts WHERE id = ?`).get(id) as unknown as { id: string; status: string } | undefined;
    if (!a) throw new AppError(404, 'هشدار یافت نشد.', 'NOT_FOUND');
    if (a.status !== 'active') throw new AppError(409, 'فقط هشدار فعال قابل لغو است.', 'NOT_ACTIVE');
    db.prepare(`UPDATE lost_alerts SET status = 'expired', updated_at = ? WHERE id = ?`).run(nowIso(), id);
    logStatusChange({
      entityType: 'alert',
      entityId: id,
      actorId: ctx.adminId,
      actorRole: 'admin',
      fromStatus: 'active',
      toStatus: 'expired',
      note: `لغو توسط مدیریت: ${why}`,
    });
    writeAdminAudit({ ctx, action: 'alert.cancelled', entityType: 'alert', entityId: id, details: { reason: why } });
  });
}

/** تمدید ۱ تا ۵ روز (همان سقف عمر هشدار در سامانه) از «هم‌اکنون یا انقضای فعلی، هرکدام دیرتر» */
export function extendAlert(ctx: AuditContext, id: string, daysRaw: unknown, reason: unknown): { expiresAt: string } {
  const why = requireReason(reason);
  const days = Number(daysRaw);
  if (!Number.isInteger(days) || days < 1 || days > CONFIG.LOST_ALERT_TTL_DAYS) {
    throw new AppError(400, `مدت تمدید باید بین ۱ تا ${CONFIG.LOST_ALERT_TTL_DAYS} روز باشد.`, 'INVALID_DAYS');
  }
  return runInTransaction((db) => {
    const a = db.prepare(`SELECT id, status, expires_at FROM lost_alerts WHERE id = ?`).get(id) as unknown as
      | { id: string; status: string; expires_at: string }
      | undefined;
    if (!a) throw new AppError(404, 'هشدار یافت نشد.', 'NOT_FOUND');
    if (a.status === 'resolved') throw new AppError(409, 'هشدار حل‌شده قابل تمدید نیست.', 'NOT_EXTENDABLE');
    const now = nowIso();
    const base = a.expires_at > now ? new Date(a.expires_at) : new Date();
    const expiresAt = addDaysIso(base, days);
    db.prepare(`UPDATE lost_alerts SET status = 'active', expires_at = ?, near_expiry_notified = 0, updated_at = ? WHERE id = ?`).run(
      expiresAt,
      now,
      id
    );
    logStatusChange({
      entityType: 'alert',
      entityId: id,
      actorId: ctx.adminId,
      actorRole: 'admin',
      fromStatus: a.status,
      toStatus: 'active',
      note: `تمدید ${days} روزه توسط مدیریت: ${why}`,
    });
    writeAdminAudit({ ctx, action: 'alert.extended', entityType: 'alert', entityId: id, details: { days, reason: why } });
    return { expiresAt };
  });
}

// ---------------------------------------------------------------------------
// اعلان‌ها
// ---------------------------------------------------------------------------

export function notificationOverview() {
  const db = getDb();
  const since7 = addDaysIso(new Date(), -7);
  const since30 = addDaysIso(new Date(), -30);
  const one = (sql: string, ...p: (string | number)[]) => (db.prepare(sql).get(...p) as unknown as { c: number }).c;
  const byType = db
    .prepare(
      `SELECT type, COUNT(*) AS total, SUM(is_read) AS read_count FROM notifications
       WHERE created_at >= ? GROUP BY type ORDER BY total DESC`
    )
    .all(since30) as unknown as { type: string; total: number; read_count: number | null }[];
  const smsByStatus = db
    .prepare(`SELECT status, COUNT(*) AS c FROM sms_logs WHERE created_at >= ? GROUP BY status`)
    .all(since7) as unknown as { status: string; c: number }[];
  const smsFailures = db
    .prepare(
      `SELECT id, event_type, provider, status, created_at FROM sms_logs
       WHERE status != 'sent' ORDER BY created_at DESC LIMIT 20`
    )
    .all() as unknown as { id: string; event_type: string; provider: string; status: string; created_at: string }[];

  return {
    totals: {
      last7days: one(`SELECT COUNT(*) AS c FROM notifications WHERE created_at >= ?`, since7),
      last30days: one(`SELECT COUNT(*) AS c FROM notifications WHERE created_at >= ?`, since30),
      unreadTotal: one(`SELECT COUNT(*) AS c FROM notifications WHERE is_read = 0`),
      usersWithNotificationsEnabled: one(`SELECT COUNT(*) AS c FROM users WHERE notifications_enabled = 1 AND is_suspended = 0`),
    },
    byType: byType.map((t) => ({ type: t.type, total: t.total, read: t.read_count ?? 0 })),
    sms: {
      provider: CONFIG.SMS_PROVIDER,
      last7days: smsByStatus.map((s) => ({ status: s.status, count: s.c })),
      // فقط متادیتا؛ شماره‌ی گیرنده و متن پیامک (که ممکن است کد ورود باشد) هرگز نمایش داده نمی‌شود
      recentFailures: smsFailures.map((f) => ({
        id: f.id,
        eventType: f.event_type,
        provider: f.provider,
        status: f.status,
        createdAt: f.created_at,
      })),
    },
    // سامانه‌ی Push مرورگر (اشتراک‌ها و وضعیت ارسال) هنوز در پروژه پیاده نشده است
    push: { implemented: false as const },
  };
}

export function listRecentNotifications(query: Record<string, unknown>) {
  const p = parsePaging(query, { createdAt: 'n.created_at', type: 'n.type' }, 'createdAt');
  const w = new WhereBuilder();
  const type = str(query.type, 40);
  if (type) w.add('n.type = ?', type);
  if (query.system === '1') w.add(`n.type IN ('system_message', 'moderation_notice')`);
  const userId = str(query.userId, 60);
  if (userId) w.add('n.user_id = ?', userId);
  const db = getDb();
  const total = (db.prepare(`SELECT COUNT(*) AS c FROM notifications n ${w.sql}`).get(...w.params) as unknown as { c: number }).c;
  const rows = db
    .prepare(
      `SELECT n.id, n.type, n.title, n.is_read, n.created_at, n.user_id, u.display_name
       FROM notifications n JOIN users u ON u.id = n.user_id ${w.sql}
       ORDER BY ${p.orderBy} LIMIT ? OFFSET ?`
    )
    .all(...w.params, p.pageSize, p.offset) as unknown as {
    id: string;
    type: string;
    title: string;
    is_read: number;
    created_at: string;
    user_id: string;
    display_name: string;
  }[];
  return buildPage(
    rows.map((r) => ({
      id: r.id,
      type: r.type,
      title: r.title,
      isRead: Boolean(r.is_read),
      createdAt: r.created_at,
      userId: r.user_id,
      userName: r.display_name,
    })),
    total,
    p
  );
}

function validateMessage(titleRaw: unknown, bodyRaw: unknown): { title: string; body: string } {
  const title = typeof titleRaw === 'string' ? titleRaw.trim() : '';
  const body = typeof bodyRaw === 'string' ? bodyRaw.trim() : '';
  if (title.length < 3 || title.length > 80) throw new AppError(400, 'عنوان باید بین ۳ تا ۸۰ نویسه باشد.', 'INVALID_TITLE');
  if (body.length < 5 || body.length > 500) throw new AppError(400, 'متن پیام باید بین ۵ تا ۵۰۰ نویسه باشد.', 'INVALID_BODY');
  return { title, body };
}

/** پیام سیستمی برای یک کاربر مشخص (داخل سامانه؛ پیامک نیست) */
export function sendNotificationToUser(ctx: AuditContext, userId: unknown, titleRaw: unknown, bodyRaw: unknown): { sent: number } {
  const { title, body } = validateMessage(titleRaw, bodyRaw);
  if (typeof userId !== 'string' || !userId) throw new AppError(400, 'کاربر مقصد مشخص نیست.', 'INVALID_USER');
  const u = getDb().prepare(`SELECT id, is_suspended FROM users WHERE id = ?`).get(userId) as unknown as
    | { id: string; is_suspended: number }
    | undefined;
  if (!u) throw new AppError(404, 'کاربر یافت نشد.', 'NOT_FOUND');
  createNotification({ userId, type: 'system_message', title, body, linkPath: '/notifications', metadata: { sentByAdmin: true } });
  writeAdminAudit({ ctx, action: 'notification.sent', entityType: 'user', entityId: userId, details: { title } });
  return { sent: 1 };
}

/** پیام به همه‌ی کاربران فعال (غیرمسدود و غیرنمایشی)؛ اتمیک و فقط با تأیید مجدد */
export function broadcastNotification(ctx: AuditContext, titleRaw: unknown, bodyRaw: unknown): { sent: number } {
  const { title, body } = validateMessage(titleRaw, bodyRaw);
  return runInTransaction((db) => {
    const users = db.prepare(`SELECT id FROM users WHERE is_suspended = 0 AND is_demo = 0`).all() as unknown as { id: string }[];
    for (const u of users) {
      createNotification({ userId: u.id, type: 'system_message', title, body, linkPath: '/notifications', metadata: { sentByAdmin: true } });
    }
    writeAdminAudit({ ctx, action: 'notification.broadcast', details: { title, recipients: users.length } });
    return { sent: users.length };
  });
}

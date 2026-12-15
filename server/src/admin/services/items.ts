import { CONFIG } from '../../config.js';
import { addDaysIso, getDb, nowIso, runInTransaction } from '../../db/database.js';
import { createNotification } from '../../services/notificationService.js';
import { logStatusChange } from '../../services/auditService.js';
import { signImageUrl } from '../../utils/crypto.js';
import { AppError } from '../../utils/errors.js';
import { writeAdminAudit, type AuditContext } from '../adminAudit.js';
import { WhereBuilder, buildPage, isoDate, likePattern, oneOf, parsePaging, requireReason, str, type Paged } from '../queryUtils.js';
import { adminHistory, listNotes } from './notes.js';

export const ITEM_STATUSES = ['active', 'claimed', 'delivered', 'expired', 'removed'] as const;
export const CATEGORY_IDS = [
  'electronics',
  'bag',
  'keys',
  'id_documents',
  'bank_cards',
  'jewelry_watch',
  'clothing',
  'other',
] as const;

const SORTABLE = {
  createdAt: 'fi.created_at',
  expiresAt: 'fi.expires_at',
  title: 'fi.title',
  status: 'fi.status',
  reports: 'reports_count',
};

export interface ItemListRow {
  id: string;
  title: string;
  category: string;
  status: string;
  areaName: string;
  finderId: string;
  finderName: string;
  createdAt: string;
  expiresAt: string;
  reportsCount: number;
  claimsCount: number;
  isDemo: boolean;
}

function itemFilters(query: Record<string, unknown>): WhereBuilder {
  const w = new WhereBuilder();
  const q = str(query.q, 80);
  if (q) w.add(`(fi.title LIKE ? ESCAPE '\\' OR fi.id LIKE ? ESCAPE '\\')`, likePattern(q), likePattern(q));
  const status = oneOf(query.status, ITEM_STATUSES);
  if (status) w.add('fi.status = ?', status);
  const category = oneOf(query.category, CATEGORY_IDS);
  if (category) w.add('fi.category = ?', category);
  const area = str(query.area, 80);
  if (area) w.add(`fi.area_name LIKE ? ESCAPE '\\'`, likePattern(area));
  const finder = str(query.userId, 60);
  if (finder) w.add('fi.finder_id = ?', finder);
  const from = isoDate(query.from);
  const to = isoDate(query.to);
  if (from) w.add('fi.created_at >= ?', from);
  if (to) w.add('fi.created_at <= ?', to);
  const expFrom = isoDate(query.expFrom);
  const expTo = isoDate(query.expTo);
  if (expFrom) w.add('fi.expires_at >= ?', expFrom);
  if (expTo) w.add('fi.expires_at <= ?', expTo);
  if (query.reported === '1') w.add('EXISTS (SELECT 1 FROM reports r WHERE r.item_id = fi.id)');
  return w;
}

const LIST_SELECT = `
  SELECT fi.id, fi.title, fi.category, fi.status, fi.area_name, fi.finder_id, u.display_name AS finder_name,
         fi.created_at, fi.expires_at, fi.is_demo,
         (SELECT COUNT(*) FROM reports r WHERE r.item_id = fi.id) AS reports_count,
         (SELECT COUNT(*) FROM ownership_claims c WHERE c.item_id = fi.id) AS claims_count
  FROM found_items fi JOIN users u ON u.id = fi.finder_id`;

interface ItemListDbRow {
  id: string;
  title: string;
  category: string;
  status: string;
  area_name: string;
  finder_id: string;
  finder_name: string;
  created_at: string;
  expires_at: string;
  is_demo: number;
  reports_count: number;
  claims_count: number;
}

function mapRow(r: ItemListDbRow): ItemListRow {
  return {
    id: r.id,
    title: r.title,
    category: r.category,
    status: r.status,
    areaName: r.area_name,
    finderId: r.finder_id,
    finderName: r.finder_name,
    createdAt: r.created_at,
    expiresAt: r.expires_at,
    reportsCount: r.reports_count,
    claimsCount: r.claims_count,
    isDemo: Boolean(r.is_demo),
  };
}

export function listItems(query: Record<string, unknown>): Paged<ItemListRow> {
  const p = parsePaging(query, SORTABLE, 'createdAt');
  const w = itemFilters(query);
  const db = getDb();
  const total = (
    db.prepare(`SELECT COUNT(*) AS c FROM found_items fi ${w.sql}`).get(...w.params) as unknown as { c: number }
  ).c;
  const rows = db
    .prepare(`${LIST_SELECT} ${w.sql} ORDER BY ${p.orderBy} LIMIT ? OFFSET ?`)
    .all(...w.params, p.pageSize, p.offset) as unknown as ItemListDbRow[];
  return buildPage(rows.map(mapRow), total, p);
}

/** برای خروجی CSV: همان فیلترها، حداکثر ۱۰٬۰۰۰ ردیف و فقط ستون‌های غیرحساس */
export function exportItems(query: Record<string, unknown>): Record<string, unknown>[] {
  const w = itemFilters(query);
  const rows = getDb()
    .prepare(`${LIST_SELECT} ${w.sql} ORDER BY fi.created_at DESC LIMIT 10000`)
    .all(...w.params) as unknown as ItemListDbRow[];
  return rows.map((r) => ({ ...mapRow(r) }));
}

/** تشخیص ساده‌ی آگهی‌های تکراری: همان کاربر، همان دسته و عنوان یکسان، در ۷ روز اخیر */
function findDuplicates(item: { id: string; finder_id: string; category: string; title: string; created_at: string }) {
  const since = addDaysIso(new Date(item.created_at), -7);
  return getDb()
    .prepare(
      `SELECT id, title, status, created_at FROM found_items
       WHERE id != ? AND finder_id = ? AND category = ? AND lower(title) = lower(?) AND created_at >= ?
       ORDER BY created_at DESC LIMIT 5`
    )
    .all(item.id, item.finder_id, item.category, item.title, since) as unknown as {
    id: string;
    title: string;
    status: string;
    created_at: string;
  }[];
}

export function getItemDetail(id: string) {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT fi.*, u.display_name AS finder_name, u.is_suspended AS finder_suspended,
              sp.name AS safe_point_name
       FROM found_items fi JOIN users u ON u.id = fi.finder_id
       LEFT JOIN safe_points sp ON sp.id = fi.safe_point_id
       WHERE fi.id = ?`
    )
    .get(id) as unknown as
    | {
        id: string;
        finder_id: string;
        finder_name: string;
        finder_suspended: number;
        title: string;
        category: string;
        description: string;
        area_name: string;
        lat: number;
        lng: number;
        found_at: string;
        delivery_method: string;
        safe_point_name: string | null;
        status: string;
        expires_at: string;
        relist_count: number;
        is_demo: number;
        created_at: string;
        updated_at: string;
      }
    | undefined;
  if (!row) throw new AppError(404, 'آگهی یافت نشد.', 'NOT_FOUND');

  const reports = db
    .prepare(
      `SELECT r.id, r.reason, r.details, r.status, r.resolution, r.created_at, u.display_name AS reporter_name
       FROM reports r JOIN users u ON u.id = r.reporter_id WHERE r.item_id = ? ORDER BY r.created_at DESC LIMIT 20`
    )
    .all(id) as unknown as {
    id: string;
    reason: string;
    details: string;
    status: string;
    resolution: string | null;
    created_at: string;
    reporter_name: string;
  }[];
  const claims = db
    .prepare(`SELECT id, status, attempt_number, created_at FROM ownership_claims WHERE item_id = ? ORDER BY created_at DESC LIMIT 20`)
    .all(id) as unknown as { id: string; status: string; attempt_number: number; created_at: string }[];
  const statusHistory = db
    .prepare(
      `SELECT actor_role, from_status, to_status, note, created_at FROM audit_logs
       WHERE entity_type = 'item' AND entity_id = ? ORDER BY created_at DESC LIMIT 50`
    )
    .all(id) as unknown as { actor_role: string; from_status: string | null; to_status: string; note: string; created_at: string }[];

  return {
    id: row.id,
    title: row.title,
    category: row.category,
    description: row.description,
    areaName: row.area_name,
    lat: row.lat,
    lng: row.lng,
    foundAt: row.found_at,
    deliveryMethod: row.delivery_method,
    safePointName: row.safe_point_name,
    status: row.status,
    expiresAt: row.expires_at,
    relistCount: row.relist_count,
    isDemo: Boolean(row.is_demo),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    finder: { id: row.finder_id, name: row.finder_name, isSuspended: Boolean(row.finder_suspended) },
    // تصویر کامل فقط برای ناظر، با لینک امضاشده و کوتاه‌مدت (۱۰ دقیقه)؛ برای آگهی‌های حذف‌شده نمایش داده نمی‌شود
    imageUrl: row.status === 'removed' ? null : signImageUrl(row.id, 'full', 600),
    // متن سؤال‌ها نمایش داده می‌شود ولی پاسخ‌های درست هرگز برنمی‌گردند
    questionCount: (
      db.prepare(`SELECT COUNT(*) AS c FROM item_questions WHERE item_id = ?`).get(id) as unknown as { c: number }
    ).c,
    reports: reports.map((r) => ({
      id: r.id,
      reason: r.reason,
      details: r.details,
      status: r.status,
      resolution: r.resolution,
      createdAt: r.created_at,
      reporterName: r.reporter_name,
    })),
    claims: claims.map((c) => ({ id: c.id, status: c.status, attemptNumber: c.attempt_number, createdAt: c.created_at })),
    possibleDuplicates: findDuplicates(row).map((d) => ({ id: d.id, title: d.title, status: d.status, createdAt: d.created_at })),
    statusHistory: statusHistory.map((h) => ({
      actorRole: h.actor_role,
      fromStatus: h.from_status,
      toStatus: h.to_status,
      note: h.note,
      createdAt: h.created_at,
    })),
    notes: listNotes('item', id),
    adminHistory: adminHistory('item', id),
  };
}

// ---------------------------------------------------------------------------
// عملیات مدیریتی
// ---------------------------------------------------------------------------

interface ItemState {
  id: string;
  finder_id: string;
  title: string;
  status: string;
  expires_at: string;
}

function loadItem(id: string): ItemState {
  const row = getDb()
    .prepare(`SELECT id, finder_id, title, status, expires_at FROM found_items WHERE id = ?`)
    .get(id) as unknown as ItemState | undefined;
  if (!row) throw new AppError(404, 'آگهی یافت نشد.', 'NOT_FOUND');
  return row;
}

/** حذف نرم (Soft Delete): آگهی از سایت عمومی پنهان می‌شود ولی در دیتابیس می‌ماند و قابل بازیابی است */
export function removeItemTx(ctx: AuditContext, id: string, reason: string, notifyOwner = true): void {
  const item = loadItem(id);
  if (item.status === 'removed') throw new AppError(409, 'این آگهی قبلاً حذف شده است.', 'ALREADY_REMOVED');
  if (item.status === 'claimed' || item.status === 'delivered') {
    // آگهی‌ای که مالکیتش تأیید شده یا تحویل شده، پرونده‌ی فعال دارد؛ حذفش فرایند تحویل را خراب می‌کند
    throw new AppError(409, 'آگهی دارای پرونده‌ی تأییدشده یا تحویل‌شده را نمی‌توان حذف کرد.', 'ITEM_IN_PROGRESS');
  }
  const now = nowIso();
  getDb().prepare(`UPDATE found_items SET status = 'removed', updated_at = ? WHERE id = ?`).run(now, id);
  logStatusChange({
    entityType: 'item',
    entityId: id,
    actorId: ctx.adminId,
    actorRole: 'admin',
    fromStatus: item.status,
    toStatus: 'removed',
    note: `حذف توسط مدیریت: ${reason}`,
  });
  writeAdminAudit({ ctx, action: 'item.removed', entityType: 'item', entityId: id, details: { reason, from: item.status } });
  if (notifyOwner) {
    createNotification({
      userId: item.finder_id,
      type: 'moderation_notice',
      title: 'آگهی شما توسط مدیریت حذف شد',
      body: `آگهی «${item.title}» پس از بررسی مدیریت از سایت حذف شد.`,
      linkPath: '/my-ads',
      metadata: { itemId: id },
    });
  }
}

export function removeItem(ctx: AuditContext, id: string, reason: unknown): void {
  const why = requireReason(reason);
  runInTransaction(() => removeItemTx(ctx, id, why));
}

export function restoreItem(ctx: AuditContext, id: string, reason: unknown): { status: string } {
  const why = requireReason(reason);
  return runInTransaction((db) => {
    const item = loadItem(id);
    if (item.status !== 'removed') throw new AppError(409, 'فقط آگهی حذف‌شده قابل بازیابی است.', 'NOT_REMOVED');
    const now = nowIso();
    const next = item.expires_at > now ? 'active' : 'expired';
    db.prepare(`UPDATE found_items SET status = ?, updated_at = ? WHERE id = ?`).run(next, now, id);
    logStatusChange({
      entityType: 'item',
      entityId: id,
      actorId: ctx.adminId,
      actorRole: 'admin',
      fromStatus: 'removed',
      toStatus: next,
      note: `بازیابی توسط مدیریت: ${why}`,
    });
    writeAdminAudit({ ctx, action: 'item.restored', entityType: 'item', entityId: id, details: { reason: why, to: next } });
    createNotification({
      userId: item.finder_id,
      type: 'moderation_notice',
      title: 'آگهی شما بازیابی شد',
      body: `آگهی «${item.title}» پس از بررسی مجدد دوباره در دسترس قرار گرفت.`,
      linkPath: '/my-ads',
      metadata: { itemId: id },
    });
    return { status: next };
  });
}

/** تمدید: از «هم‌اکنون یا انقضای فعلی (هر کدام دیرتر)» به‌اندازه‌ی چند روز (۱ تا ۷) */
export function extendItem(ctx: AuditContext, id: string, daysRaw: unknown, reason: unknown): { expiresAt: string } {
  const why = requireReason(reason);
  const days = Number(daysRaw);
  if (!Number.isInteger(days) || days < 1 || days > 7) {
    throw new AppError(400, 'مدت تمدید باید بین ۱ تا ۷ روز باشد.', 'INVALID_DAYS');
  }
  return runInTransaction((db) => {
    const item = loadItem(id);
    if (item.status !== 'active' && item.status !== 'expired') {
      throw new AppError(409, 'فقط آگهی فعال یا منقضی‌شده قابل تمدید است.', 'NOT_EXTENDABLE');
    }
    const now = nowIso();
    const base = item.expires_at > now ? new Date(item.expires_at) : new Date();
    const expiresAt = addDaysIso(base, days);
    db.prepare(`UPDATE found_items SET status = 'active', expires_at = ?, near_expiry_notified = 0, updated_at = ? WHERE id = ?`).run(
      expiresAt,
      now,
      id
    );
    logStatusChange({
      entityType: 'item',
      entityId: id,
      actorId: ctx.adminId,
      actorRole: 'admin',
      fromStatus: item.status,
      toStatus: 'active',
      note: `تمدید ${days} روزه توسط مدیریت: ${why}`,
    });
    writeAdminAudit({ ctx, action: 'item.extended', entityType: 'item', entityId: id, details: { days, reason: why } });
    return { expiresAt };
  });
}

/** عملیات گروهی؛ همه یا هیچ (تراکنش اتمیک). حداکثر ۵۰ آگهی در هر درخواست. */
export function bulkItems(
  ctx: AuditContext,
  action: 'remove' | 'extend',
  ids: unknown,
  reason: unknown,
  days?: unknown
): { count: number } {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 50 || ids.some((i) => typeof i !== 'string')) {
    throw new AppError(400, 'بین ۱ تا ۵۰ آگهی انتخاب کنید.', 'INVALID_SELECTION');
  }
  const unique = [...new Set(ids as string[])];
  const why = requireReason(reason);
  runInTransaction(() => {
    for (const id of unique) {
      if (action === 'remove') removeItemTx(ctx, id, why);
      else {
        const d = Number(days);
        if (!Number.isInteger(d) || d < 1 || d > 7) throw new AppError(400, 'مدت تمدید باید بین ۱ تا ۷ روز باشد.', 'INVALID_DAYS');
        // استفاده‌ی مستقیم از منطق تمدید داخل همین تراکنش
        const item = loadItem(id);
        if (item.status !== 'active' && item.status !== 'expired') {
          throw new AppError(409, `آگهی «${item.title}» قابل تمدید نیست.`, 'NOT_EXTENDABLE');
        }
        const now = nowIso();
        const base = item.expires_at > now ? new Date(item.expires_at) : new Date();
        getDb()
          .prepare(`UPDATE found_items SET status = 'active', expires_at = ?, near_expiry_notified = 0, updated_at = ? WHERE id = ?`)
          .run(addDaysIso(base, d), now, id);
        logStatusChange({
          entityType: 'item',
          entityId: id,
          actorId: ctx.adminId,
          actorRole: 'admin',
          fromStatus: item.status,
          toStatus: 'active',
          note: `تمدید گروهی ${d} روزه: ${why}`,
        });
      }
    }
    writeAdminAudit({ ctx, action: `item.bulk_${action}`, entityType: 'item', details: { count: unique.length, reason: why } });
  });
  return { count: unique.length };
}

export const ITEM_TTL_DAYS = CONFIG.FOUND_ITEM_TTL_DAYS;

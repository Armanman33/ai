import { getDb, nowIso, runInTransaction } from '../../db/database.js';
import { AppError } from '../../utils/errors.js';
import { writeAdminAudit, type AuditContext } from '../adminAudit.js';
import { WhereBuilder, buildPage, isoDate, likePattern, oneOf, parsePaging, requireReason, str, type Paged } from '../queryUtils.js';
import { removeItemTx } from './items.js';
import { adminHistory, listNotes } from './notes.js';
import { suspendUserTx } from './users.js';

export const REPORT_STAGES = ['new', 'in_review', 'needs_info', 'upheld', 'dismissed', 'closed'] as const;
export type ReportStage = (typeof REPORT_STAGES)[number];

/** وضعیت‌های مدیریتی بر پایه‌ی سه وضعیت قدیمی دیتابیس (open/reviewed/resolved) + ستون‌های resolution و needs_info */
export function reportStage(status: string, resolution: string | null, needsInfo: number): ReportStage {
  if (status === 'open') return 'new';
  if (status === 'reviewed') return needsInfo ? 'needs_info' : 'in_review';
  if (resolution === 'upheld') return 'upheld';
  if (resolution === 'dismissed') return 'dismissed';
  return 'closed';
}

const STAGE_SQL: Record<ReportStage, string> = {
  new: `r.status = 'open'`,
  in_review: `r.status = 'reviewed' AND r.needs_info = 0`,
  needs_info: `r.status = 'reviewed' AND r.needs_info = 1`,
  upheld: `r.status = 'resolved' AND r.resolution = 'upheld'`,
  dismissed: `r.status = 'resolved' AND r.resolution = 'dismissed'`,
  closed: `r.status = 'resolved' AND (r.resolution = 'closed' OR r.resolution IS NULL)`,
};

const SORTABLE = { createdAt: 'r.created_at', reason: 'r.reason', status: 'r.status' };

export const REPORT_REASONS = ['fake_ad', 'extortion', 'privacy_violation', 'unsafe_delivery', 'other'] as const;

interface ReportListDbRow {
  id: string;
  reason: string;
  details: string;
  status: string;
  resolution: string | null;
  needs_info: number;
  created_at: string;
  item_id: string | null;
  item_title: string | null;
  item_status: string | null;
  reporter_id: string;
  reporter_name: string;
  reported_user_id: string | null;
  reported_name: string | null;
  assigned_admin_id: string | null;
  assigned_username: string | null;
  same_item_reports: number;
}

function filters(query: Record<string, unknown>, adminId: string): WhereBuilder {
  const w = new WhereBuilder();
  const stage = oneOf(query.stage, REPORT_STAGES);
  if (stage) w.add(STAGE_SQL[stage]);
  const reason = oneOf(query.reason, REPORT_REASONS);
  if (reason) w.add('r.reason = ?', reason);
  const q = str(query.q, 80);
  if (q) w.add(`(fi.title LIKE ? ESCAPE '\\' OR r.id LIKE ? ESCAPE '\\' OR r.item_id LIKE ? ESCAPE '\\')`, likePattern(q), likePattern(q), likePattern(q));
  const assigned = str(query.assigned, 60);
  if (assigned === 'me') w.add('r.assigned_admin_id = ?', adminId);
  else if (assigned === 'none') w.add('r.assigned_admin_id IS NULL');
  else if (assigned) w.add('r.assigned_admin_id = ?', assigned);
  if (query.duplicates === '1') {
    w.add('r.item_id IS NOT NULL AND (SELECT COUNT(*) FROM reports r2 WHERE r2.item_id = r.item_id) > 1');
  }
  const from = isoDate(query.from);
  const to = isoDate(query.to);
  if (from) w.add('r.created_at >= ?', from);
  if (to) w.add('r.created_at <= ?', to);
  return w;
}

const LIST_SELECT = `
  SELECT r.id, r.reason, r.details, r.status, r.resolution, r.needs_info, r.created_at, r.item_id,
         fi.title AS item_title, fi.status AS item_status,
         r.reporter_id, ru.display_name AS reporter_name,
         r.reported_user_id, tu.display_name AS reported_name,
         r.assigned_admin_id, a.username AS assigned_username,
         (SELECT COUNT(*) FROM reports r2 WHERE r2.item_id = r.item_id) AS same_item_reports
  FROM reports r
  JOIN users ru ON ru.id = r.reporter_id
  LEFT JOIN users tu ON tu.id = r.reported_user_id
  LEFT JOIN found_items fi ON fi.id = r.item_id
  LEFT JOIN admins a ON a.id = r.assigned_admin_id`;

function mapRow(r: ReportListDbRow) {
  return {
    id: r.id,
    reason: r.reason,
    details: r.details,
    stage: reportStage(r.status, r.resolution, r.needs_info),
    createdAt: r.created_at,
    itemId: r.item_id,
    itemTitle: r.item_title,
    itemStatus: r.item_status,
    reporterId: r.reporter_id,
    reporterName: r.reporter_name,
    reportedUserId: r.reported_user_id,
    reportedUserName: r.reported_name,
    assignedAdminId: r.assigned_admin_id,
    assignedTo: r.assigned_username,
    sameItemReports: r.same_item_reports,
  };
}

export function listReports(query: Record<string, unknown>, adminId: string): Paged<ReturnType<typeof mapRow>> {
  const p = parsePaging(query, SORTABLE, 'createdAt');
  const w = filters(query, adminId);
  const db = getDb();
  const total = (
    db
      .prepare(`SELECT COUNT(*) AS c FROM reports r LEFT JOIN found_items fi ON fi.id = r.item_id ${w.sql}`)
      .get(...w.params) as unknown as { c: number }
  ).c;
  const rows = db
    .prepare(`${LIST_SELECT} ${w.sql} ORDER BY ${p.orderBy} LIMIT ? OFFSET ?`)
    .all(...w.params, p.pageSize, p.offset) as unknown as ReportListDbRow[];
  return buildPage(rows.map(mapRow), total, p);
}

export function exportReports(query: Record<string, unknown>, adminId: string): Record<string, unknown>[] {
  const w = filters(query, adminId);
  const rows = getDb()
    .prepare(`${LIST_SELECT} ${w.sql} ORDER BY r.created_at DESC LIMIT 10000`)
    .all(...w.params) as unknown as ReportListDbRow[];
  return rows.map((r) => {
    const m = mapRow(r);
    return { ...m, details: '' };
  });
}

export function getReportDetail(id: string) {
  const db = getDb();
  const row = db.prepare(`${LIST_SELECT} WHERE r.id = ?`).get(id) as unknown as ReportListDbRow | undefined;
  if (!row) throw new AppError(404, 'گزارش یافت نشد.', 'NOT_FOUND');
  const extra = db
    .prepare(`SELECT reviewed_at, updated_at FROM reports WHERE id = ?`)
    .get(id) as unknown as { reviewed_at: string | null; updated_at: string | null };

  const similarOnItem = row.item_id
    ? (db
        .prepare(
          `SELECT r.id, r.reason, r.status, r.resolution, r.needs_info, r.created_at, u.display_name AS reporter_name
           FROM reports r JOIN users u ON u.id = r.reporter_id
           WHERE r.item_id = ? AND r.id != ? ORDER BY r.created_at DESC LIMIT 20`
        )
        .all(row.item_id, id) as unknown as {
        id: string;
        reason: string;
        status: string;
        resolution: string | null;
        needs_info: number;
        created_at: string;
        reporter_name: string;
      }[])
    : [];
  const otherAgainstUser = row.reported_user_id
    ? (db
        .prepare(
          `SELECT id, reason, status, resolution, needs_info, created_at FROM reports
           WHERE reported_user_id = ? AND id != ? ORDER BY created_at DESC LIMIT 20`
        )
        .all(row.reported_user_id, id) as unknown as {
        id: string;
        reason: string;
        status: string;
        resolution: string | null;
        needs_info: number;
        created_at: string;
      }[])
    : [];

  return {
    ...mapRow(row),
    reviewedAt: extra.reviewed_at,
    updatedAt: extra.updated_at,
    similarOnItem: similarOnItem.map((s) => ({
      id: s.id,
      reason: s.reason,
      stage: reportStage(s.status, s.resolution, s.needs_info),
      createdAt: s.created_at,
      reporterName: s.reporter_name,
    })),
    otherAgainstUser: otherAgainstUser.map((s) => ({
      id: s.id,
      reason: s.reason,
      stage: reportStage(s.status, s.resolution, s.needs_info),
      createdAt: s.created_at,
    })),
    notes: listNotes('report', id),
    history: adminHistory('report', id),
  };
}

function loadReport(id: string) {
  const row = getDb()
    .prepare(`SELECT id, status, item_id, reported_user_id, assigned_admin_id FROM reports WHERE id = ?`)
    .get(id) as unknown as
    | { id: string; status: string; item_id: string | null; reported_user_id: string | null; assigned_admin_id: string | null }
    | undefined;
  if (!row) throw new AppError(404, 'گزارش یافت نشد.', 'NOT_FOUND');
  return row;
}

export type ReportAction =
  | { action: 'start_review' }
  | { action: 'needs_info' }
  | { action: 'assign'; adminId: string }
  | {
      action: 'resolve';
      resolution: 'upheld' | 'dismissed' | 'closed';
      note: string;
      removeItem?: boolean;
      suspendUser?: boolean;
    };

export function applyReportAction(ctx: AuditContext, id: string, input: ReportAction): void {
  runInTransaction((db) => {
    const r = loadReport(id);
    const now = nowIso();

    if (input.action === 'assign') {
      const target = db
        .prepare(`SELECT id, is_active FROM admins WHERE id = ?`)
        .get(input.adminId) as unknown as { id: string; is_active: number } | undefined;
      if (!target || !target.is_active) throw new AppError(400, 'مدیر انتخاب‌شده معتبر نیست.', 'INVALID_ASSIGNEE');
      db.prepare(`UPDATE reports SET assigned_admin_id = ?, updated_at = ? WHERE id = ?`).run(target.id, now, id);
      writeAdminAudit({ ctx, action: 'report.assigned', entityType: 'report', entityId: id, details: { assignee: target.id } });
      return;
    }

    if (r.status === 'resolved') throw new AppError(409, 'این گزارش قبلاً نهایی شده است.', 'ALREADY_RESOLVED');

    if (input.action === 'start_review') {
      db.prepare(
        `UPDATE reports SET status = 'reviewed', needs_info = 0, reviewed_at = COALESCE(reviewed_at, ?),
                assigned_admin_id = COALESCE(assigned_admin_id, ?), updated_at = ? WHERE id = ?`
      ).run(now, ctx.adminId, now, id);
      writeAdminAudit({ ctx, action: 'report.review_started', entityType: 'report', entityId: id });
      return;
    }

    if (input.action === 'needs_info') {
      db.prepare(
        `UPDATE reports SET status = 'reviewed', needs_info = 1, reviewed_at = COALESCE(reviewed_at, ?),
                assigned_admin_id = COALESCE(assigned_admin_id, ?), updated_at = ? WHERE id = ?`
      ).run(now, ctx.adminId, now, id);
      writeAdminAudit({ ctx, action: 'report.needs_info', entityType: 'report', entityId: id });
      return;
    }

    // resolve
    const note = requireReason(input.note, 5, 400);
    if (!['upheld', 'dismissed', 'closed'].includes(input.resolution)) {
      throw new AppError(400, 'نتیجه‌ی گزارش معتبر نیست.', 'INVALID_RESOLUTION');
    }
    if ((input.removeItem || input.suspendUser) && input.resolution !== 'upheld') {
      throw new AppError(400, 'اقدام روی آگهی یا کاربر فقط هنگام «تأیید تخلف» مجاز است.', 'ACTION_NOT_ALLOWED');
    }
    const actions: string[] = [];
    if (input.removeItem) {
      if (!r.item_id) throw new AppError(400, 'این گزارش آگهی مرتبطی ندارد.', 'NO_ITEM');
      const item = db.prepare(`SELECT status FROM found_items WHERE id = ?`).get(r.item_id) as unknown as { status: string } | undefined;
      if (item && item.status !== 'removed') {
        removeItemTx(ctx, r.item_id, `گزارش تخلف ${id.slice(0, 8)}: ${note}`);
        actions.push('item_removed');
      }
    }
    if (input.suspendUser) {
      if (!r.reported_user_id) throw new AppError(400, 'این گزارش کاربر هدفی ندارد.', 'NO_USER');
      const u = db.prepare(`SELECT is_suspended FROM users WHERE id = ?`).get(r.reported_user_id) as unknown as
        | { is_suspended: number }
        | undefined;
      if (u && !u.is_suspended) {
        suspendUserTx(ctx, r.reported_user_id, `گزارش تخلف ${id.slice(0, 8)}: ${note}`);
        actions.push('user_suspended');
      }
    }
    db.prepare(
      `UPDATE reports SET status = 'resolved', resolution = ?, needs_info = 0, reviewed_at = COALESCE(reviewed_at, ?),
              assigned_admin_id = COALESCE(assigned_admin_id, ?), updated_at = ? WHERE id = ?`
    ).run(input.resolution, now, ctx.adminId, now, id);
    writeAdminAudit({
      ctx,
      action: 'report.resolved',
      entityType: 'report',
      entityId: id,
      details: { resolution: input.resolution, note, actions },
    });
  });
}

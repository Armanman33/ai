import { getDb } from '../../db/database.js';
import { AppError } from '../../utils/errors.js';
import { writeAdminAudit, type AuditContext } from '../adminAudit.js';
import { WhereBuilder, buildPage, isoDate, likePattern, oneOf, parsePaging, requireReason, str, type Paged } from '../queryUtils.js';
import { adminHistory, listNotes } from './notes.js';

export const CLAIM_STATUSES = ['pending_review', 'rejected', 'verified', 'cancelled'] as const;
export const DELIVERY_STATUSES = [
  'pending_coordination',
  'courier_requested',
  'handed_to_courier',
  'safe_point_selected',
  'received_at_safe_point',
  'delivered',
] as const;
/** تحویلی که بیش از ۷۲ ساعت بدون پیشرفت مانده باشد «معطل» حساب می‌شود (تعریف ما، نه وضعیت دیتابیس) */
export const STALLED_HOURS = 72;
export const PENDING_CLAIM_WARN_HOURS = 48;

const CLAIM_SORT = { createdAt: 'c.created_at', updatedAt: 'c.updated_at', status: 'c.status', attempt: 'c.attempt_number' };

interface ClaimRow {
  id: string;
  item_id: string;
  item_title: string;
  loser_id: string;
  claimant_name: string;
  finder_id: string;
  finder_name: string;
  status: string;
  attempt_number: number;
  verified_by: string | null;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
  delivery_status: string | null;
}

const CLAIM_SELECT = `
  SELECT c.id, c.item_id, fi.title AS item_title, c.loser_id, lu.display_name AS claimant_name,
         c.finder_id, fu.display_name AS finder_name, c.status, c.attempt_number, c.verified_by,
         c.verified_at, c.created_at, c.updated_at, d.status AS delivery_status
  FROM ownership_claims c
  JOIN found_items fi ON fi.id = c.item_id
  JOIN users lu ON lu.id = c.loser_id
  JOIN users fu ON fu.id = c.finder_id
  LEFT JOIN deliveries d ON d.claim_id = c.id`;

function claimFilters(query: Record<string, unknown>): WhereBuilder {
  const w = new WhereBuilder();
  const status = oneOf(query.status, CLAIM_STATUSES);
  if (status) w.add('c.status = ?', status);
  const q = str(query.q, 80);
  if (q) w.add(`(fi.title LIKE ? ESCAPE '\\' OR c.id LIKE ? ESCAPE '\\' OR c.item_id LIKE ? ESCAPE '\\')`, likePattern(q), likePattern(q), likePattern(q));
  const itemId = str(query.itemId, 60);
  if (itemId) w.add('c.item_id = ?', itemId);
  const userId = str(query.userId, 60);
  if (userId) w.add('(c.loser_id = ? OR c.finder_id = ?)', userId, userId);
  const from = isoDate(query.from);
  const to = isoDate(query.to);
  if (from) w.add('c.created_at >= ?', from);
  if (to) w.add('c.created_at <= ?', to);
  if (query.stale === '1') {
    w.add(`c.status = 'pending_review' AND c.created_at < ?`, new Date(Date.now() - PENDING_CLAIM_WARN_HOURS * 3600_000).toISOString());
  }
  return w;
}

function mapClaim(r: ClaimRow) {
  return {
    id: r.id,
    itemId: r.item_id,
    itemTitle: r.item_title,
    claimantId: r.loser_id,
    claimantName: r.claimant_name,
    finderId: r.finder_id,
    finderName: r.finder_name,
    status: r.status,
    attemptNumber: r.attempt_number,
    verifiedBy: r.verified_by,
    verifiedAt: r.verified_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    deliveryStatus: r.delivery_status,
  };
}

export function listClaims(query: Record<string, unknown>): Paged<ReturnType<typeof mapClaim>> {
  const p = parsePaging(query, CLAIM_SORT, 'createdAt');
  const w = claimFilters(query);
  const db = getDb();
  const total = (
    db
      .prepare(`SELECT COUNT(*) AS c FROM ownership_claims c JOIN found_items fi ON fi.id = c.item_id ${w.sql}`)
      .get(...w.params) as unknown as { c: number }
  ).c;
  const rows = db
    .prepare(`${CLAIM_SELECT} ${w.sql} ORDER BY ${p.orderBy} LIMIT ? OFFSET ?`)
    .all(...w.params, p.pageSize, p.offset) as unknown as ClaimRow[];
  return buildPage(rows.map(mapClaim), total, p);
}

export function getClaimDetail(id: string) {
  const db = getDb();
  const row = db.prepare(`${CLAIM_SELECT} WHERE c.id = ?`).get(id) as unknown as ClaimRow | undefined;
  if (!row) throw new AppError(404, 'پرونده یافت نشد.', 'NOT_FOUND');
  // فقط شمارنده‌ها؛ نه پاسخ‌ها و نه متن گفت‌وگو
  const extra = db
    .prepare(`SELECT finder_note FROM ownership_claims WHERE id = ?`)
    .get(id) as unknown as { finder_note: string | null };
  const attempts = db
    .prepare(`SELECT failed_attempts, permanently_blocked, last_attempt_at FROM ownership_attempts WHERE user_id = ? AND item_id = ?`)
    .get(row.loser_id, row.item_id) as unknown as
    | { failed_attempts: number; permanently_blocked: number; last_attempt_at: string }
    | undefined;
  const messages = (
    db.prepare(`SELECT COUNT(*) AS c FROM chat_messages WHERE claim_id = ?`).get(id) as unknown as { c: number }
  ).c;
  const questionCount = (
    db.prepare(`SELECT COUNT(*) AS c FROM item_questions WHERE item_id = ?`).get(row.item_id) as unknown as { c: number }
  ).c;
  const statusHistory = db
    .prepare(
      `SELECT actor_role, from_status, to_status, note, created_at FROM audit_logs
       WHERE entity_type = 'claim' AND entity_id = ? ORDER BY created_at DESC LIMIT 50`
    )
    .all(id) as unknown as { actor_role: string; from_status: string | null; to_status: string; note: string; created_at: string }[];
  const delivery = db.prepare(`SELECT id FROM deliveries WHERE claim_id = ?`).get(id) as unknown as { id: string } | undefined;

  return {
    ...mapClaim(row),
    finderNote: extra.finder_note,
    questionCount,
    chatMessageCount: messages,
    attempts: attempts
      ? {
          failedAttempts: attempts.failed_attempts,
          permanentlyBlocked: Boolean(attempts.permanently_blocked),
          lastAttemptAt: attempts.last_attempt_at,
        }
      : null,
    deliveryId: delivery?.id ?? null,
    statusHistory: statusHistory.map((h) => ({
      actorRole: h.actor_role,
      fromStatus: h.from_status,
      toStatus: h.to_status,
      note: h.note,
      createdAt: h.created_at,
    })),
    notes: listNotes('claim', id),
    adminHistory: adminHistory('claim', id),
  };
}

/**
 * نمایش پاسخ‌هایی که مدعی ارسال کرده است. بسیار حساس:
 * - فقط با مجوز claims.reveal_sensitive + تأیید مجدد رمز + ذکر دلیل
 * - پاسخ‌های درست ثبت‌شده توسط یابنده هرگز از این مسیر خارج نمی‌شوند
 * - خودِ پاسخ‌ها در Audit Log ذخیره نمی‌شوند؛ فقط ثبت می‌شود که چه کسی و چرا دید
 */
export function revealClaimAnswers(ctx: AuditContext, id: string, reason: unknown) {
  const why = requireReason(reason, 10, 300);
  const db = getDb();
  const claim = db
    .prepare(`SELECT id, item_id, answers_json FROM ownership_claims WHERE id = ?`)
    .get(id) as unknown as { id: string; item_id: string; answers_json: string } | undefined;
  if (!claim) throw new AppError(404, 'پرونده یافت نشد.', 'NOT_FOUND');
  let answers: unknown[] = [];
  try {
    const parsed = JSON.parse(claim.answers_json) as unknown;
    if (Array.isArray(parsed)) answers = parsed;
  } catch {
    answers = [];
  }
  const questions = db
    .prepare(`SELECT question_index, question_text FROM item_questions WHERE item_id = ? ORDER BY question_index ASC`)
    .all(claim.item_id) as unknown as { question_index: number; question_text: string }[];
  writeAdminAudit({ ctx, action: 'claim.answers_revealed', entityType: 'claim', entityId: id, details: { reason: why } });
  return questions.map((q, i) => ({
    index: q.question_index,
    question: q.question_text,
    submittedAnswer: typeof answers[i] === 'string' ? (answers[i] as string) : '',
  }));
}

// ---------------------------------------------------------------------------
// تحویل
// ---------------------------------------------------------------------------

const DELIVERY_SORT = { createdAt: 'd.created_at', updatedAt: 'd.updated_at', status: 'd.status' };

interface DeliveryRow {
  id: string;
  claim_id: string;
  item_id: string;
  item_title: string;
  method: string;
  status: string;
  safe_point_name: string | null;
  courier_destination_masked: string | null;
  safe_point_operator_name: string | null;
  safe_point_receipt_no: string | null;
  final_receipt_no: string | null;
  handover_code_hash: string | null;
  handover_code_used_at: string | null;
  pickup_code_hash: string | null;
  pickup_code_used_at: string | null;
  handed_over_at: string | null;
  delivered_at: string | null;
  created_at: string;
  updated_at: string;
}

const DELIVERY_SELECT = `
  SELECT d.id, d.claim_id, d.item_id, fi.title AS item_title, d.method, d.status, sp.name AS safe_point_name,
         d.courier_destination_masked, d.safe_point_operator_name, d.safe_point_receipt_no, d.final_receipt_no,
         d.handover_code_hash, d.handover_code_used_at, d.pickup_code_hash, d.pickup_code_used_at,
         d.handed_over_at, d.delivered_at, d.created_at, d.updated_at
  FROM deliveries d
  JOIN found_items fi ON fi.id = d.item_id
  LEFT JOIN safe_points sp ON sp.id = d.safe_point_id`;

function mapDelivery(r: DeliveryRow) {
  const stalledBefore = Date.now() - STALLED_HOURS * 3600_000;
  return {
    id: r.id,
    claimId: r.claim_id,
    itemId: r.item_id,
    itemTitle: r.item_title,
    method: r.method,
    status: r.status,
    safePointName: r.safe_point_name,
    courierDestinationMasked: r.courier_destination_masked,
    operatorName: r.safe_point_operator_name,
    safePointReceiptNo: r.safe_point_receipt_no,
    finalReceiptNo: r.final_receipt_no,
    // فقط وضعیت کدها؛ نه خود کد و نه هش آن
    codes: {
      handoverIssued: Boolean(r.handover_code_hash),
      handoverUsed: Boolean(r.handover_code_used_at),
      pickupIssued: Boolean(r.pickup_code_hash),
      pickupUsed: Boolean(r.pickup_code_used_at),
    },
    handedOverAt: r.handed_over_at,
    deliveredAt: r.delivered_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    stalled: r.status !== 'delivered' && new Date(r.updated_at).getTime() < stalledBefore,
  };
}

export function listDeliveries(query: Record<string, unknown>): Paged<ReturnType<typeof mapDelivery>> {
  const p = parsePaging(query, DELIVERY_SORT, 'updatedAt');
  const w = new WhereBuilder();
  const status = oneOf(query.status, DELIVERY_STATUSES);
  if (status) w.add('d.status = ?', status);
  const method = oneOf(query.method, ['courier', 'safe_point'] as const);
  if (method) w.add('d.method = ?', method);
  const q = str(query.q, 80);
  if (q) w.add(`(fi.title LIKE ? ESCAPE '\\' OR d.id LIKE ? ESCAPE '\\' OR d.claim_id LIKE ? ESCAPE '\\')`, likePattern(q), likePattern(q), likePattern(q));
  if (query.stalled === '1') {
    w.add(`d.status != 'delivered' AND d.updated_at < ?`, new Date(Date.now() - STALLED_HOURS * 3600_000).toISOString());
  }
  if (query.active === '1') w.add(`d.status != 'delivered'`);
  const from = isoDate(query.from);
  const to = isoDate(query.to);
  if (from) w.add('d.created_at >= ?', from);
  if (to) w.add('d.created_at <= ?', to);

  const db = getDb();
  const total = (
    db
      .prepare(`SELECT COUNT(*) AS c FROM deliveries d JOIN found_items fi ON fi.id = d.item_id ${w.sql}`)
      .get(...w.params) as unknown as { c: number }
  ).c;
  const rows = db
    .prepare(`${DELIVERY_SELECT} ${w.sql} ORDER BY ${p.orderBy} LIMIT ? OFFSET ?`)
    .all(...w.params, p.pageSize, p.offset) as unknown as DeliveryRow[];
  return buildPage(rows.map(mapDelivery), total, p);
}

export function getDeliveryDetail(id: string) {
  const db = getDb();
  const row = db.prepare(`${DELIVERY_SELECT} WHERE d.id = ?`).get(id) as unknown as DeliveryRow | undefined;
  if (!row) throw new AppError(404, 'تحویل یافت نشد.', 'NOT_FOUND');
  const history = db
    .prepare(
      `SELECT actor_role, from_status, to_status, note, created_at FROM audit_logs
       WHERE entity_type = 'delivery' AND entity_id = ? ORDER BY created_at DESC LIMIT 50`
    )
    .all(id) as unknown as { actor_role: string; from_status: string | null; to_status: string; note: string; created_at: string }[];
  return {
    ...mapDelivery(row),
    statusHistory: history.map((h) => ({
      actorRole: h.actor_role,
      fromStatus: h.from_status,
      toStatus: h.to_status,
      note: h.note,
      createdAt: h.created_at,
    })),
    notes: listNotes('delivery', id),
    adminHistory: adminHistory('delivery', id),
  };
}

import { getDb } from '../../db/database.js';
import { WhereBuilder, buildPage, isoDate, likePattern, oneOf, parsePaging, str, type Paged } from '../queryUtils.js';
import { safeJson } from './notes.js';

const SORT = { createdAt: 'created_at', action: 'action' };

interface AuditDbRow {
  id: string;
  admin_id: string | null;
  admin_username: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  result: string;
  details_json: string;
  ip: string | null;
  created_at: string;
}

function filters(query: Record<string, unknown>): WhereBuilder {
  const w = new WhereBuilder();
  const action = str(query.action, 60);
  if (action) w.add(`action LIKE ? ESCAPE '\\'`, likePattern(action));
  const admin = str(query.admin, 60);
  if (admin) w.add('(admin_id = ? OR admin_username = ?)', admin, admin);
  const entityType = str(query.entityType, 30);
  if (entityType) w.add('entity_type = ?', entityType);
  const entityId = str(query.entityId, 60);
  if (entityId) w.add('entity_id = ?', entityId);
  const result = oneOf(query.result, ['success', 'denied', 'failed'] as const);
  if (result) w.add('result = ?', result);
  const from = isoDate(query.from);
  const to = isoDate(query.to);
  if (from) w.add('created_at >= ?', from);
  if (to) w.add('created_at <= ?', to);
  return w;
}

function map(r: AuditDbRow) {
  return {
    id: r.id,
    adminId: r.admin_id,
    adminUsername: r.admin_username,
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id,
    result: r.result,
    details: safeJson(r.details_json),
    ip: r.ip,
    createdAt: r.created_at,
  };
}

export function listAdminAudit(query: Record<string, unknown>): Paged<ReturnType<typeof map>> {
  const p = parsePaging(query, SORT, 'createdAt');
  const w = filters(query);
  const db = getDb();
  const total = (db.prepare(`SELECT COUNT(*) AS c FROM admin_audit_log ${w.sql}`).get(...w.params) as unknown as { c: number }).c;
  const rows = db
    .prepare(
      `SELECT id, admin_id, admin_username, action, entity_type, entity_id, result, details_json, ip, created_at
       FROM admin_audit_log ${w.sql} ORDER BY ${p.orderBy} LIMIT ? OFFSET ?`
    )
    .all(...w.params, p.pageSize, p.offset) as unknown as AuditDbRow[];
  return buildPage(rows.map(map), total, p);
}

export function exportAdminAudit(query: Record<string, unknown>): Record<string, unknown>[] {
  const w = filters(query);
  const rows = getDb()
    .prepare(
      `SELECT id, admin_id, admin_username, action, entity_type, entity_id, result, details_json, ip, created_at
       FROM admin_audit_log ${w.sql} ORDER BY created_at DESC LIMIT 10000`
    )
    .all(...w.params) as unknown as AuditDbRow[];
  return rows.map((r) => {
    const m = map(r);
    return { ...m, details: JSON.stringify(m.details) };
  });
}

/** رویدادهای وضعیت خود سامانه (تغییر وضعیت آگهی، هشدار، ادعا و تحویل) از جدول audit_logs قدیمی */
export function listSystemEvents(query: Record<string, unknown>) {
  const p = parsePaging(query, { createdAt: 'created_at' }, 'createdAt');
  const w = new WhereBuilder();
  const entityType = oneOf(query.entityType, ['item', 'alert', 'claim', 'delivery'] as const);
  if (entityType) w.add('entity_type = ?', entityType);
  const actorRole = str(query.actorRole, 30);
  if (actorRole) w.add('actor_role = ?', actorRole);
  const toStatus = str(query.toStatus, 40);
  if (toStatus) w.add('to_status = ?', toStatus);
  const from = isoDate(query.from);
  const to = isoDate(query.to);
  if (from) w.add('created_at >= ?', from);
  if (to) w.add('created_at <= ?', to);
  const db = getDb();
  const total = (db.prepare(`SELECT COUNT(*) AS c FROM audit_logs ${w.sql}`).get(...w.params) as unknown as { c: number }).c;
  const rows = db
    .prepare(
      `SELECT id, entity_type, entity_id, actor_role, from_status, to_status, note, created_at
       FROM audit_logs ${w.sql} ORDER BY ${p.orderBy} LIMIT ? OFFSET ?`
    )
    .all(...w.params, p.pageSize, p.offset) as unknown as {
    id: string;
    entity_type: string;
    entity_id: string;
    actor_role: string;
    from_status: string | null;
    to_status: string;
    note: string;
    created_at: string;
  }[];
  return buildPage(
    rows.map((r) => ({
      id: r.id,
      entityType: r.entity_type,
      entityId: r.entity_id,
      actorRole: r.actor_role,
      fromStatus: r.from_status,
      toStatus: r.to_status,
      note: r.note,
      createdAt: r.created_at,
    })),
    total,
    p
  );
}

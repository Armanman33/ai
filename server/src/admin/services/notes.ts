import { getDb, nowIso } from '../../db/database.js';
import { generateId } from '../../utils/crypto.js';
import { AppError } from '../../utils/errors.js';
import { writeAdminAudit, type AuditContext } from '../adminAudit.js';

export type NoteEntity = 'user' | 'item' | 'report' | 'claim' | 'delivery' | 'alert';
export const NOTE_ENTITIES: readonly NoteEntity[] = ['user', 'item', 'report', 'claim', 'delivery', 'alert'];

const ENTITY_TABLE: Record<NoteEntity, string> = {
  user: 'users',
  item: 'found_items',
  report: 'reports',
  claim: 'ownership_claims',
  delivery: 'deliveries',
  alert: 'lost_alerts',
};

export interface NoteDto {
  id: string;
  kind: 'note' | 'issue';
  body: string;
  adminUsername: string;
  createdAt: string;
}

export function listNotes(entityType: NoteEntity, entityId: string): NoteDto[] {
  const rows = getDb()
    .prepare(
      `SELECT id, kind, body, admin_username, created_at FROM admin_notes
       WHERE entity_type = ? AND entity_id = ? ORDER BY created_at DESC LIMIT 100`
    )
    .all(entityType, entityId) as unknown as {
    id: string;
    kind: 'note' | 'issue';
    body: string;
    admin_username: string;
    created_at: string;
  }[];
  return rows.map((r) => ({ id: r.id, kind: r.kind, body: r.body, adminUsername: r.admin_username, createdAt: r.created_at }));
}

export function addNote(
  ctx: AuditContext,
  entityType: NoteEntity,
  entityId: string,
  body: unknown,
  kind: 'note' | 'issue' = 'note'
): NoteDto {
  const text = typeof body === 'string' ? body.trim() : '';
  if (text.length < 3 || text.length > 1000) {
    throw new AppError(400, 'متن یادداشت باید بین ۳ تا ۱۰۰۰ نویسه باشد.', 'INVALID_NOTE');
  }
  const exists = getDb().prepare(`SELECT 1 AS x FROM ${ENTITY_TABLE[entityType]} WHERE id = ?`).get(entityId);
  if (!exists) throw new AppError(404, 'مورد موردنظر یافت نشد.', 'NOT_FOUND');
  const id = generateId();
  const now = nowIso();
  getDb()
    .prepare(
      `INSERT INTO admin_notes (id, entity_type, entity_id, kind, admin_id, admin_username, body, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(id, entityType, entityId, kind, ctx.adminId ?? '', ctx.username ?? '', text, now);
  writeAdminAudit({
    ctx,
    action: kind === 'issue' ? 'note.issue_added' : 'note.added',
    entityType,
    entityId,
    details: { noteLength: text.length },
  });
  return { id, kind, body: text, adminUsername: ctx.username ?? '', createdAt: now };
}

export function adminHistory(entityType: string, entityId: string, limit = 50) {
  const rows = getDb()
    .prepare(
      `SELECT id, admin_username, action, result, details_json, created_at FROM admin_audit_log
       WHERE entity_type = ? AND entity_id = ? ORDER BY created_at DESC LIMIT ?`
    )
    .all(entityType, entityId, limit) as unknown as {
    id: string;
    admin_username: string | null;
    action: string;
    result: string;
    details_json: string;
    created_at: string;
  }[];
  return rows.map((r) => ({
    id: r.id,
    adminUsername: r.admin_username,
    action: r.action,
    result: r.result,
    details: safeJson(r.details_json),
    createdAt: r.created_at,
  }));
}

export function safeJson(json: string): Record<string, unknown> {
  try {
    const v = JSON.parse(json) as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

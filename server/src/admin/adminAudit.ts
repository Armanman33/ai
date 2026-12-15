import { getDb, nowIso } from '../db/database.js';
import { generateId } from '../utils/crypto.js';

/** هویت و محل درخواست مدیر؛ برای هر رکورد Audit Log ذخیره می‌شود */
export interface AuditContext {
  adminId: string | null;
  username: string | null;
  ip: string | null;
  userAgent: string | null;
}

export type AuditResult = 'success' | 'denied' | 'failed';

// هرگز این کلیدها (رمز، توکن، کد یک‌بارمصرف، پاسخ‌های محرمانه، شماره تلفن) داخل Log ذخیره نمی‌شوند
const SECRET_KEY_PATTERN = /password|secret|token|otp|code|answer|hash|cookie|authorization|phone|csrf/i;
const MAX_STRING = 300;
const MAX_JSON = 4000;

export function sanitizeAuditDetails(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return value.length > MAX_STRING ? value.slice(0, MAX_STRING) + '…' : value;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (depth >= 3) return '[TRUNCATED]';
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => sanitizeAuditDetails(v, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SECRET_KEY_PATTERN.test(k) ? '[REDACTED]' : sanitizeAuditDetails(v, depth + 1);
    }
    return out;
  }
  return String(value);
}

export function writeAdminAudit(params: {
  ctx: AuditContext;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  result?: AuditResult;
  details?: Record<string, unknown>;
}): void {
  let json = JSON.stringify(sanitizeAuditDetails(params.details ?? {}));
  if (json.length > MAX_JSON) json = JSON.stringify({ truncated: true });
  getDb()
    .prepare(
      `INSERT INTO admin_audit_log
         (id, admin_id, admin_username, action, entity_type, entity_id, result, details_json, ip, user_agent, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      generateId(),
      params.ctx.adminId,
      params.ctx.username,
      params.action,
      params.entityType ?? null,
      params.entityId ?? null,
      params.result ?? 'success',
      json,
      params.ctx.ip,
      params.ctx.userAgent ? params.ctx.userAgent.slice(0, 200) : null,
      nowIso()
    );
}

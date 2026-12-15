import { addMinutesIso, getDb, nowIso } from '../db/database.js';
import { generateId, generateSessionToken, hashSecret, safeEqual } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';
import { burnPasswordCheck, hashPassword, validatePasswordStrength, verifyPassword } from './password.js';
import {
  AdminRole,
  Permission,
  isRole,
  parseExtraPermissions,
  resolvePermissions,
  sanitizeExtraPermissions,
} from './permissions.js';

export const SESSION_IDLE_MINUTES = 120;
export const SESSION_ABSOLUTE_HOURS = 12;
export const REAUTH_MINUTES = 10;
export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MINUTES = 15;
export const MAX_ACTIVE_SESSIONS = 5;

export const GENERIC_LOGIN_ERROR = 'نام کاربری یا رمز عبور اشتباه است، یا ورود موقتاً محدود شده است.';

interface AdminRow {
  id: string;
  username: string;
  display_name: string;
  password_hash: string;
  role: AdminRole;
  extra_permissions_json: string;
  is_active: number;
  must_change_password: number;
  failed_logins: number;
  locked_until: string | null;
  last_login_at: string | null;
  disabled_reason: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminContext {
  id: string;
  username: string;
  displayName: string;
  role: AdminRole;
  permissions: Set<Permission>;
  sessionHash: string;
  reauthUntil: string | null;
  mustChangePassword: boolean;
}

export interface PublicAdmin {
  id: string;
  username: string;
  displayName: string;
  role: AdminRole;
  extraPermissions: Permission[];
  permissions: Permission[];
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  disabledReason: string | null;
  createdAt: string;
}

export function toPublicAdmin(row: AdminRow): PublicAdmin {
  const extra = parseExtraPermissions(row.extra_permissions_json);
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    extraPermissions: extra,
    permissions: [...resolvePermissions(row.role, extra)],
    isActive: Boolean(row.is_active),
    mustChangePassword: Boolean(row.must_change_password),
    lastLoginAt: row.last_login_at,
    disabledReason: row.disabled_reason,
    createdAt: row.created_at,
  };
}

export function validateUsername(username: string): string | null {
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/i.test(username)) {
    return 'نام کاربری باید ۳ تا ۳۲ نویسه از حروف انگلیسی، عدد، نقطه، خط تیره یا زیرخط باشد.';
  }
  return null;
}

/** توکن CSRF از روی نشست مشتق می‌شود (بدون ذخیره)، پس بعد از رفرش صفحه هم از /me قابل دریافت است */
export function csrfTokenFor(sessionHash: string): string {
  return hashSecret(`admin-csrf:${sessionHash}`);
}

export function verifyCsrfToken(sessionHash: string, provided: string | undefined): boolean {
  if (!provided || provided.length > 200) return false;
  return safeEqual(csrfTokenFor(sessionHash), provided);
}

function getRowById(id: string): AdminRow | undefined {
  return getDb().prepare(`SELECT * FROM admins WHERE id = ?`).get(id) as unknown as AdminRow | undefined;
}

function getRowByUsername(username: string): AdminRow | undefined {
  return getDb().prepare(`SELECT * FROM admins WHERE username = ?`).get(username) as unknown as AdminRow | undefined;
}

export function countActiveSuperAdmins(): number {
  return (
    getDb().prepare(`SELECT COUNT(*) AS c FROM admins WHERE role = 'super_admin' AND is_active = 1`).get() as unknown as {
      c: number;
    }
  ).c;
}

export async function createAdmin(params: {
  username: string;
  displayName: string;
  password: string;
  role: AdminRole;
  extraPermissions?: unknown;
  createdBy: string | null;
  mustChangePassword?: boolean;
}): Promise<PublicAdmin> {
  const usernameError = validateUsername(params.username);
  if (usernameError) throw new AppError(400, usernameError, 'INVALID_USERNAME');
  const pwError = validatePasswordStrength(params.password, params.username);
  if (pwError) throw new AppError(400, pwError, 'WEAK_PASSWORD');
  if (!isRole(params.role)) throw new AppError(400, 'نقش معتبر نیست.', 'INVALID_ROLE');
  const displayName = params.displayName.trim();
  if (displayName.length < 2 || displayName.length > 60) {
    throw new AppError(400, 'نام نمایشی باید بین ۲ تا ۶۰ نویسه باشد.', 'INVALID_NAME');
  }
  if (getRowByUsername(params.username)) {
    throw new AppError(409, 'این نام کاربری قبلاً استفاده شده است.', 'USERNAME_TAKEN');
  }

  const hash = await hashPassword(params.password);
  const id = generateId();
  const now = nowIso();
  const extra = sanitizeExtraPermissions(params.extraPermissions, params.role);
  getDb()
    .prepare(
      `INSERT INTO admins (id, username, display_name, password_hash, role, extra_permissions_json,
                           is_active, must_change_password, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`
    )
    .run(
      id,
      params.username,
      displayName,
      hash,
      params.role,
      JSON.stringify(extra),
      params.mustChangePassword ? 1 : 0,
      params.createdBy,
      now,
      now
    );
  return toPublicAdmin(getRowById(id)!);
}

/**
 * بررسی نام کاربری/رمز با قفل موقت بعد از ۵ تلاش ناموفق.
 * همیشه یک پیام عمومی برمی‌گرداند تا مهاجم نتواند وجود نام کاربری را حدس بزند.
 */
export async function authenticateAdmin(username: string, password: string): Promise<AdminRow> {
  const row = getRowByUsername(username);
  const now = nowIso();

  if (!row) {
    await burnPasswordCheck(password);
    throw new AppError(401, GENERIC_LOGIN_ERROR, 'INVALID_CREDENTIALS');
  }

  const locked = row.locked_until !== null && row.locked_until > now;
  const ok = await verifyPassword(password, row.password_hash);

  if (locked || !row.is_active) {
    throw new AppError(401, GENERIC_LOGIN_ERROR, 'INVALID_CREDENTIALS');
  }

  const db = getDb();
  if (!ok) {
    const failed = row.failed_logins + 1;
    const lockUntil = failed >= MAX_FAILED_LOGINS ? addMinutesIso(new Date(), LOCKOUT_MINUTES) : null;
    db.prepare(`UPDATE admins SET failed_logins = ?, locked_until = ?, updated_at = ? WHERE id = ?`).run(
      lockUntil ? 0 : failed,
      lockUntil,
      now,
      row.id
    );
    throw new AppError(401, GENERIC_LOGIN_ERROR, 'INVALID_CREDENTIALS');
  }

  db.prepare(`UPDATE admins SET failed_logins = 0, locked_until = NULL, last_login_at = ?, updated_at = ? WHERE id = ?`).run(
    now,
    now,
    row.id
  );
  return row;
}

export function createAdminSession(adminId: string, ip: string | null, userAgent: string | null): { token: string; hash: string } {
  const db = getDb();
  const token = generateSessionToken();
  const hash = hashSecret(`admin-session:${token}`);
  const now = new Date();
  db.prepare(
    `INSERT INTO admin_sessions (token_hash, admin_id, created_at, expires_at, last_seen_at, ip, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    hash,
    adminId,
    now.toISOString(),
    addMinutesIso(now, SESSION_ABSOLUTE_HOURS * 60),
    now.toISOString(),
    ip,
    userAgent ? userAgent.slice(0, 200) : null
  );
  // حداکثر ۵ نشست هم‌زمان؛ قدیمی‌ترین‌ها بسته می‌شوند
  db.prepare(
    `DELETE FROM admin_sessions WHERE admin_id = ? AND token_hash NOT IN (
       SELECT token_hash FROM admin_sessions WHERE admin_id = ? ORDER BY created_at DESC LIMIT ?
     )`
  ).run(adminId, adminId, MAX_ACTIVE_SESSIONS);
  return { token, hash };
}

export function loadAdminSession(token: string): AdminContext | null {
  const db = getDb();
  const hash = hashSecret(`admin-session:${token}`);
  const row = db
    .prepare(
      `SELECT s.token_hash, s.created_at AS s_created, s.expires_at, s.last_seen_at, s.reauth_until,
              a.id, a.username, a.display_name, a.role, a.extra_permissions_json, a.is_active, a.must_change_password
       FROM admin_sessions s JOIN admins a ON a.id = s.admin_id
       WHERE s.token_hash = ?`
    )
    .get(hash) as unknown as
    | {
        token_hash: string;
        s_created: string;
        expires_at: string;
        last_seen_at: string;
        reauth_until: string | null;
        id: string;
        username: string;
        display_name: string;
        role: AdminRole;
        extra_permissions_json: string;
        is_active: number;
        must_change_password: number;
      }
    | undefined;
  if (!row) return null;

  const now = new Date();
  const nowStr = now.toISOString();
  const idleLimit = addMinutesIso(new Date(row.last_seen_at), SESSION_IDLE_MINUTES);
  if (!row.is_active || row.expires_at <= nowStr || idleLimit <= nowStr) {
    db.prepare(`DELETE FROM admin_sessions WHERE token_hash = ?`).run(hash);
    return null;
  }
  // به‌روزرسانی last_seen حداکثر دقیقه‌ای یک‌بار (کاهش نوشتن روی دیتابیس)
  if (now.getTime() - new Date(row.last_seen_at).getTime() > 60_000) {
    db.prepare(`UPDATE admin_sessions SET last_seen_at = ? WHERE token_hash = ?`).run(nowStr, hash);
  }
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    permissions: resolvePermissions(row.role, parseExtraPermissions(row.extra_permissions_json)),
    sessionHash: hash,
    reauthUntil: row.reauth_until,
    mustChangePassword: Boolean(row.must_change_password),
  };
}

export function revokeSession(sessionHash: string): void {
  getDb().prepare(`DELETE FROM admin_sessions WHERE token_hash = ?`).run(sessionHash);
}

export function revokeAllSessions(adminId: string, exceptHash?: string): number {
  const db = getDb();
  const r = exceptHash
    ? db.prepare(`DELETE FROM admin_sessions WHERE admin_id = ? AND token_hash != ?`).run(adminId, exceptHash)
    : db.prepare(`DELETE FROM admin_sessions WHERE admin_id = ?`).run(adminId);
  return Number(r.changes);
}

export function listAdminSessions(adminId: string, currentHash?: string) {
  const rows = getDb()
    .prepare(
      `SELECT token_hash, created_at, last_seen_at, expires_at, ip, user_agent
       FROM admin_sessions WHERE admin_id = ? AND expires_at > ? ORDER BY last_seen_at DESC`
    )
    .all(adminId, nowIso()) as unknown as {
    token_hash: string;
    created_at: string;
    last_seen_at: string;
    expires_at: string;
    ip: string | null;
    user_agent: string | null;
  }[];
  return rows.map((r) => ({
    // شناسه‌ی قابل ارجاع برای لغو نشست؛ هش کامل توکن هرگز به مرورگر نمی‌رود
    id: r.token_hash.slice(0, 16),
    createdAt: r.created_at,
    lastSeenAt: r.last_seen_at,
    expiresAt: r.expires_at,
    ip: r.ip,
    userAgent: r.user_agent,
    current: currentHash ? r.token_hash === currentHash : false,
  }));
}

export function revokeSessionByPrefix(adminId: string, prefix: string, exceptHash: string): boolean {
  if (!/^[a-f0-9]{16}$/.test(prefix)) return false;
  const r = getDb()
    .prepare(`DELETE FROM admin_sessions WHERE admin_id = ? AND substr(token_hash, 1, 16) = ? AND token_hash != ?`)
    .run(adminId, prefix, exceptHash);
  return Number(r.changes) > 0;
}

export function markReauthenticated(sessionHash: string): string {
  const until = addMinutesIso(new Date(), REAUTH_MINUTES);
  getDb().prepare(`UPDATE admin_sessions SET reauth_until = ? WHERE token_hash = ?`).run(until, sessionHash);
  return until;
}

export async function verifyAdminPassword(adminId: string, password: string): Promise<boolean> {
  const row = getRowById(adminId);
  if (!row) return false;
  return verifyPassword(password, row.password_hash);
}

export async function changeOwnPassword(adminId: string, current: string, next: string, keepSessionHash: string): Promise<void> {
  const row = getRowById(adminId);
  if (!row || !(await verifyPassword(current, row.password_hash))) {
    throw new AppError(400, 'رمز عبور فعلی درست نیست.', 'WRONG_PASSWORD');
  }
  const err = validatePasswordStrength(next, row.username);
  if (err) throw new AppError(400, err, 'WEAK_PASSWORD');
  if (await verifyPassword(next, row.password_hash)) {
    throw new AppError(400, 'رمز جدید باید با رمز فعلی متفاوت باشد.', 'SAME_PASSWORD');
  }
  getDb()
    .prepare(`UPDATE admins SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?`)
    .run(await hashPassword(next), nowIso(), adminId);
  revokeAllSessions(adminId, keepSessionHash);
}

/** بازنشانی رمز توسط مدیر اصلی یا اسکریپت سرور؛ کاربر باید در ورود بعدی رمز را عوض کند */
export async function setAdminPassword(adminId: string, newPassword: string, mustChange: boolean): Promise<void> {
  const row = getRowById(adminId);
  if (!row) throw new AppError(404, 'حساب مدیر یافت نشد.', 'NOT_FOUND');
  const err = validatePasswordStrength(newPassword, row.username);
  if (err) throw new AppError(400, err, 'WEAK_PASSWORD');
  getDb()
    .prepare(
      `UPDATE admins SET password_hash = ?, must_change_password = ?, failed_logins = 0, locked_until = NULL, updated_at = ? WHERE id = ?`
    )
    .run(await hashPassword(newPassword), mustChange ? 1 : 0, nowIso(), adminId);
  revokeAllSessions(adminId);
}

export function getAdminByUsername(username: string): PublicAdmin | null {
  const row = getRowByUsername(username);
  return row ? toPublicAdmin(row) : null;
}

export function getAdminById(id: string): PublicAdmin | null {
  const row = getRowById(id);
  return row ? toPublicAdmin(row) : null;
}

export function listAdmins(): PublicAdmin[] {
  const rows = getDb().prepare(`SELECT * FROM admins ORDER BY created_at ASC`).all() as unknown as AdminRow[];
  return rows.map(toPublicAdmin);
}

export function updateAdmin(
  actorId: string,
  targetId: string,
  patch: { role?: AdminRole; extraPermissions?: unknown; isActive?: boolean; displayName?: string; reason?: string }
): PublicAdmin {
  const target = getRowById(targetId);
  if (!target) throw new AppError(404, 'حساب مدیر یافت نشد.', 'NOT_FOUND');

  const nextRole = patch.role ?? target.role;
  if (!isRole(nextRole)) throw new AppError(400, 'نقش معتبر نیست.', 'INVALID_ROLE');
  const nextActive = patch.isActive ?? Boolean(target.is_active);

  if (targetId === actorId && (nextRole !== target.role || !nextActive)) {
    throw new AppError(400, 'نمی‌توانید نقش یا وضعیت حساب خودتان را تغییر دهید.', 'SELF_MODIFY');
  }
  const losesSuper = target.role === 'super_admin' && Boolean(target.is_active) && (nextRole !== 'super_admin' || !nextActive);
  if (losesSuper && countActiveSuperAdmins() <= 1) {
    throw new AppError(400, 'حداقل یک مدیر اصلی فعال باید باقی بماند.', 'LAST_SUPER_ADMIN');
  }

  const extra =
    patch.extraPermissions !== undefined
      ? sanitizeExtraPermissions(patch.extraPermissions, nextRole)
      : sanitizeExtraPermissions(parseExtraPermissions(target.extra_permissions_json), nextRole);
  const displayName = patch.displayName?.trim() || target.display_name;
  if (displayName.length < 2 || displayName.length > 60) {
    throw new AppError(400, 'نام نمایشی باید بین ۲ تا ۶۰ نویسه باشد.', 'INVALID_NAME');
  }

  getDb()
    .prepare(
      `UPDATE admins SET role = ?, extra_permissions_json = ?, is_active = ?, display_name = ?, disabled_reason = ?, updated_at = ? WHERE id = ?`
    )
    .run(
      nextRole,
      JSON.stringify(extra),
      nextActive ? 1 : 0,
      displayName,
      nextActive ? null : (patch.reason ?? target.disabled_reason ?? null),
      nowIso(),
      targetId
    );

  // هر تغییر دسترسی یا غیرفعال‌سازی، نشست‌های باز آن مدیر را فوراً می‌بندد
  if (nextRole !== target.role || !nextActive || patch.extraPermissions !== undefined) revokeAllSessions(targetId);
  return toPublicAdmin(getRowById(targetId)!);
}

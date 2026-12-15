import { Router } from 'express';
import { z } from 'zod';
import {
  GENERIC_LOGIN_ERROR,
  authenticateAdmin,
  changeOwnPassword,
  createAdminSession,
  csrfTokenFor,
  getAdminById,
  listAdminSessions,
  markReauthenticated,
  revokeAllSessions,
  revokeSession,
  revokeSessionByPrefix,
  toPublicAdmin,
  verifyAdminPassword,
} from '../../admin/adminAccounts.js';
import { writeAdminAudit } from '../../admin/adminAudit.js';
import {
  ADMIN_COOKIE_NAME,
  adminCookieOptions,
  auditContext,
  requireAdmin,
  requireCsrf,
} from '../../middleware/adminAuth.js';
import { AppError } from '../../utils/errors.js';
import { createRateLimiter } from '../../utils/rateLimit.js';
import { parseBody } from './helpers.js';

export const adminAuthRouter = Router();

// محدودیت تلاش ورود: هم بر اساس IP و هم بر اساس نام کاربری (علاوه بر قفل ۱۵ دقیقه‌ای خود حساب)
const loginIpLimiter = createRateLimiter({
  keyPrefix: 'admin-login-ip',
  windowMs: 15 * 60 * 1000,
  max: 12,
  message: 'تعداد تلاش‌های ورود بیش از حد مجاز است. ۱۵ دقیقه دیگر دوباره تلاش کنید.',
});
const loginUserLimiter = createRateLimiter({
  keyPrefix: 'admin-login-user',
  windowMs: 15 * 60 * 1000,
  max: 8,
  keyFn: (req) => String(req.body?.username ?? '').toLowerCase().slice(0, 40) || req.ip || 'unknown',
  message: 'تعداد تلاش‌های ورود برای این حساب بیش از حد مجاز است. ۱۵ دقیقه دیگر دوباره تلاش کنید.',
});
const reauthLimiter = createRateLimiter({
  keyPrefix: 'admin-reauth',
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyFn: (req) => req.admin?.id ?? req.ip ?? 'unknown',
  message: 'تعداد تلاش‌های تأیید رمز بیش از حد مجاز است.',
});

const loginSchema = z.object({
  username: z.string().trim().min(1, 'نام کاربری را وارد کنید.').max(40),
  password: z.string().min(1, 'رمز عبور را وارد کنید.').max(200),
});

adminAuthRouter.post('/login', loginIpLimiter, loginUserLimiter, async (req, res) => {
  const body = parseBody(loginSchema, req.body);
  const base = auditContext(req);
  try {
    const row = await authenticateAdmin(body.username, body.password);
    const session = createAdminSession(row.id, req.ip ?? null, base.userAgent);
    const admin = toPublicAdmin(row);
    res.cookie(ADMIN_COOKIE_NAME, session.token, adminCookieOptions(req));
    writeAdminAudit({ ctx: { ...base, adminId: row.id, username: row.username }, action: 'auth.login' });
    res.json({ ok: true, admin, csrfToken: csrfTokenFor(session.hash), mustChangePassword: admin.mustChangePassword });
  } catch (err) {
    if (err instanceof AppError && err.code === 'INVALID_CREDENTIALS') {
      writeAdminAudit({ ctx: base, action: 'auth.login_failed', result: 'failed', details: { attemptedUsername: body.username.slice(0, 40) } });
      res.status(401).json({ ok: false, error: GENERIC_LOGIN_ERROR, code: 'INVALID_CREDENTIALS' });
      return;
    }
    throw err;
  }
});

adminAuthRouter.post('/logout', requireAdmin, requireCsrf, (req, res) => {
  writeAdminAudit({ ctx: auditContext(req), action: 'auth.logout' });
  revokeSession(req.admin!.sessionHash);
  res.clearCookie(ADMIN_COOKIE_NAME, { ...adminCookieOptions(req), maxAge: undefined });
  res.json({ ok: true });
});

adminAuthRouter.get('/me', requireAdmin, (req, res) => {
  const admin = getAdminById(req.admin!.id);
  if (!admin) {
    res.status(401).json({ ok: false, error: 'حساب یافت نشد.', code: 'ADMIN_UNAUTHENTICATED' });
    return;
  }
  res.json({
    ok: true,
    admin,
    csrfToken: csrfTokenFor(req.admin!.sessionHash),
    reauthUntil: req.admin!.reauthUntil,
    mustChangePassword: req.admin!.mustChangePassword,
  });
});

const reauthSchema = z.object({ password: z.string().min(1, 'رمز عبور را وارد کنید.').max(200) });

adminAuthRouter.post('/reauth', requireAdmin, requireCsrf, reauthLimiter, async (req, res) => {
  const body = parseBody(reauthSchema, req.body);
  const ok = await verifyAdminPassword(req.admin!.id, body.password);
  if (!ok) {
    writeAdminAudit({ ctx: auditContext(req), action: 'auth.reauth_failed', result: 'failed' });
    throw new AppError(401, 'رمز عبور درست نیست.', 'WRONG_PASSWORD');
  }
  const reauthUntil = markReauthenticated(req.admin!.sessionHash);
  writeAdminAudit({ ctx: auditContext(req), action: 'auth.reauth' });
  res.json({ ok: true, reauthUntil });
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(1).max(200),
});

adminAuthRouter.post('/change-password', requireAdmin, requireCsrf, reauthLimiter, async (req, res) => {
  const body = parseBody(changePasswordSchema, req.body);
  await changeOwnPassword(req.admin!.id, body.currentPassword, body.newPassword, req.admin!.sessionHash);
  writeAdminAudit({ ctx: auditContext(req), action: 'auth.password_changed' });
  res.json({ ok: true });
});

adminAuthRouter.get('/sessions', requireAdmin, (req, res) => {
  res.json({ ok: true, sessions: listAdminSessions(req.admin!.id, req.admin!.sessionHash) });
});

adminAuthRouter.delete('/sessions/:id', requireAdmin, requireCsrf, (req, res) => {
  const revoked = revokeSessionByPrefix(req.admin!.id, String(req.params.id), req.admin!.sessionHash);
  if (!revoked) throw new AppError(404, 'نشست یافت نشد یا نمی‌توان نشست فعلی را بست.', 'NOT_FOUND');
  writeAdminAudit({ ctx: auditContext(req), action: 'auth.session_revoked' });
  res.json({ ok: true });
});

adminAuthRouter.post('/sessions/revoke-others', requireAdmin, requireCsrf, (req, res) => {
  const count = revokeAllSessions(req.admin!.id, req.admin!.sessionHash);
  writeAdminAudit({ ctx: auditContext(req), action: 'auth.sessions_revoked_others', details: { count } });
  res.json({ ok: true, count });
});

import type { NextFunction, Request, Response } from 'express';
import { CONFIG } from '../config.js';
import { AuditContext, writeAdminAudit } from '../admin/adminAudit.js';
import {
  AdminContext,
  SESSION_ABSOLUTE_HOURS,
  loadAdminSession,
  verifyCsrfToken,
} from '../admin/adminAccounts.js';
import type { Permission } from '../admin/permissions.js';
import { formatErrorResponse } from '../utils/errors.js';

declare global {
  namespace Express {
    interface Request {
      admin?: AdminContext;
    }
  }
}

/** کوکی مدیر کاملاً جدا از کوکی کاربران عادی است و فقط برای مسیر /api/admin ارسال می‌شود */
export const ADMIN_COOKIE_NAME = 'ChikojA_admin';

export function adminCookieOptions(req: Request) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  return {
    httpOnly: true as const,
    secure: isHttps,
    sameSite: 'strict' as const,
    path: '/api/admin',
    maxAge: SESSION_ABSOLUTE_HOURS * 60 * 60 * 1000,
  };
}

export function auditContext(req: Request): AuditContext {
  return {
    adminId: req.admin?.id ?? null,
    username: req.admin?.username ?? null,
    ip: req.ip ?? null,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
  };
}

/** فقط نشست مدیر را می‌خواند (کوکی). توکن کاربران عادی در این مسیر هیچ ارزشی ندارد. */
export function attachAdmin(req: Request, _res: Response, next: NextFunction): void {
  const token = req.cookies?.[ADMIN_COOKIE_NAME];
  if (typeof token === 'string' && token.length > 10 && token.length < 200) {
    const ctx = loadAdminSession(token);
    if (ctx) req.admin = ctx;
  }
  next();
}

// وقتی مدیر موظف به تغییر رمز است فقط همین مسیرها باز هستند.
// req.path نسبت به نقطه‌ی mount است (داخل /auth فقط «/me» می‌بیند)، پس از آدرس کامل درخواست استفاده می‌کنیم.
const ALLOWED_WHILE_PASSWORD_CHANGE = ['/auth/me', '/auth/logout', '/auth/change-password'];
function isPasswordChangeRoute(req: Request): boolean {
  const pathname = req.originalUrl.split('?')[0];
  return ALLOWED_WHILE_PASSWORD_CHANGE.some((suffix) => pathname === `/api/admin${suffix}`);
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.admin) {
    res.status(401).json(formatErrorResponse('ابتدا وارد پنل مدیریت شوید.', 'ADMIN_UNAUTHENTICATED'));
    return;
  }
  if (req.admin.mustChangePassword && !isPasswordChangeRoute(req)) {
    res.status(403).json(formatErrorResponse('ابتدا رمز عبور خود را تغییر دهید.', 'PASSWORD_CHANGE_REQUIRED'));
    return;
  }
  next();
}

export function isAllowedOrigin(origin: string, hostHeader: string | undefined, publicSiteUrl: string): boolean {
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  if (hostHeader && originHost === hostHeader) return true;
  try {
    return originHost === new URL(publicSiteUrl).host;
  } catch {
    return false;
  }
}

/** برای تمام درخواست‌های تغییردهنده: بررسی Origin (اگر ارسال شده باشد) */
export function requireSameOrigin(req: Request, res: Response, next: NextFunction): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin !== 'null') {
    const host = typeof req.headers.host === 'string' ? req.headers.host : undefined;
    if (!isAllowedOrigin(origin, host, CONFIG.PUBLIC_SITE_URL)) {
      res.status(403).json(formatErrorResponse('منبع درخواست مجاز نیست.', 'BAD_ORIGIN'));
      return;
    }
  } else if (origin === 'null') {
    res.status(403).json(formatErrorResponse('منبع درخواست مجاز نیست.', 'BAD_ORIGIN'));
    return;
  }
  next();
}

/** CSRF: هدر X-CSRF-Token باید با توکن مشتق‌شده از نشست برابر باشد (برای تمام درخواست‌های غیر GET) */
export function requireCsrf(req: Request, res: Response, next: NextFunction): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  const header = req.headers['x-csrf-token'];
  if (!req.admin || typeof header !== 'string' || !verifyCsrfToken(req.admin.sessionHash, header)) {
    res.status(403).json(formatErrorResponse('توکن امنیتی درخواست نامعتبر است. صفحه را تازه کنید.', 'CSRF_INVALID'));
    return;
  }
  next();
}

/** کنترل دسترسی در سمت سرور؛ تلاش ناموفق هم در Audit Log ثبت می‌شود */
export function requirePermission(...perms: Permission[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const admin = req.admin;
    if (!admin) {
      res.status(401).json(formatErrorResponse('ابتدا وارد پنل مدیریت شوید.', 'ADMIN_UNAUTHENTICATED'));
      return;
    }
    const missing = perms.filter((p) => !admin.permissions.has(p));
    if (missing.length > 0) {
      writeAdminAudit({
        ctx: auditContext(req),
        action: 'access.denied',
        result: 'denied',
        details: { method: req.method, path: req.originalUrl.split('?')[0], missing },
      });
      res.status(403).json(formatErrorResponse('شما به این بخش دسترسی ندارید.', 'FORBIDDEN'));
      return;
    }
    next();
  };
}

/** عملیات حساس: مدیر باید در ۱۰ دقیقه‌ی اخیر رمزش را دوباره وارد کرده باشد */
export function requireRecentAuth(req: Request, res: Response, next: NextFunction): void {
  const until = req.admin?.reauthUntil;
  if (!until || until <= new Date().toISOString()) {
    res.status(403).json(formatErrorResponse('برای این عملیات حساس باید رمز عبور خود را دوباره وارد کنید.', 'REAUTH_REQUIRED'));
    return;
  }
  next();
}

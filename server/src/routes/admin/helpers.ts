import type { Request } from 'express';
import type { ZodType } from 'zod';
import { auditContext } from '../../middleware/adminAuth.js';
import { AppError } from '../../utils/errors.js';

export const ctxOf = auditContext;

export function parseBody<T>(schema: ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new AppError(400, first?.message && first.message !== 'Required' ? first.message : 'اطلاعات ارسالی معتبر نیست.', 'VALIDATION_ERROR');
  }
  return parsed.data;
}

/** برای عملیاتی که فقط در بعضی حالت‌ها حساس‌اند (مثلاً بستن گزارش همراه با مسدود کردن کاربر) */
export function assertRecentAuth(req: Request): void {
  const until = req.admin?.reauthUntil;
  if (!until || until <= new Date().toISOString()) {
    throw new AppError(403, 'برای این عملیات حساس باید رمز عبور خود را دوباره وارد کنید.', 'REAUTH_REQUIRED');
  }
}

export function q(req: Request): Record<string, unknown> {
  return req.query as Record<string, unknown>;
}

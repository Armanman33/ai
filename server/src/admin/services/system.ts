import fs from 'node:fs';
import { CONFIG, DB_PATH, STORAGE_DIR, UPLOADS_DIR } from '../../config.js';
import { checkDbHealth, getDb } from '../../db/database.js';

const startedAt = Date.now();

function fileSize(p: string): number | null {
  try {
    return fs.statSync(p).size;
  } catch {
    return null;
  }
}

function writable(dir: string): boolean {
  try {
    fs.accessSync(dir, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/** وضعیت سلامت سامانه. هیچ کلید، رمز یا مسیر حساس زیرساخت در خروجی نیست. */
export function getSystemHealth() {
  const db = checkDbHealth();
  const dbRow = getDb().prepare(`SELECT COUNT(*) AS c FROM schema_migrations`).get() as unknown as { c: number };
  let disk: { freeBytes: number; totalBytes: number } | null = null;
  try {
    const s = fs.statfsSync(STORAGE_DIR);
    disk = { freeBytes: Number(s.bavail) * Number(s.bsize), totalBytes: Number(s.blocks) * Number(s.bsize) };
  } catch {
    disk = null;
  }
  const smsFail24h = (
    getDb()
      .prepare(`SELECT COUNT(*) AS c FROM sms_logs WHERE status != 'sent' AND created_at >= ?`)
      .get(new Date(Date.now() - 86_400_000).toISOString()) as unknown as { c: number }
  ).c;

  return {
    checkedAt: new Date().toISOString(),
    services: [
      { key: 'backend', label: 'سرور (Backend)', status: 'ok' as const, detail: `زمان فعالیت: ${Math.floor((Date.now() - startedAt) / 1000)} ثانیه` },
      { key: 'database', label: 'پایگاه داده (SQLite)', status: db.ok ? ('ok' as const) : ('down' as const), detail: db.ok ? `${dbRow.c} مایگریشن اعمال‌شده` : 'خطا در اتصال' },
      {
        key: 'storage',
        label: 'ذخیره‌سازی تصاویر',
        status: writable(UPLOADS_DIR) ? ('ok' as const) : ('down' as const),
        detail: writable(UPLOADS_DIR) ? 'قابل نوشتن' : 'پوشه‌ی آپلود قابل نوشتن نیست',
      },
      {
        key: 'sms',
        label: 'پیامک',
        status:
          CONFIG.SMS_PROVIDER === 'kavenegar' && CONFIG.KAVENEGAR_API_KEY
            ? smsFail24h > 0
              ? ('degraded' as const)
              : ('ok' as const)
            : CONFIG.IS_PRODUCTION
              ? ('down' as const)
              : ('degraded' as const),
        detail:
          CONFIG.SMS_PROVIDER === 'kavenegar'
            ? CONFIG.KAVENEGAR_API_KEY
              ? `کاوه‌نگار فعال؛ ${smsFail24h} خطا در ۲۴ ساعت اخیر`
              : 'کاوه‌نگار انتخاب شده ولی کلید API تنظیم نشده'
            : 'حالت آزمایشی (sandbox)؛ پیامک واقعی ارسال نمی‌شود',
      },
      { key: 'payment', label: 'درگاه پرداخت', status: 'not_configured' as const, detail: 'درگاه پرداختی در سامانه پیاده‌سازی نشده است' },
      { key: 'push', label: 'ارسال Push', status: 'not_configured' as const, detail: 'Push مرورگر در سامانه پیاده‌سازی نشده است' },
    ],
    runtime: {
      nodeVersion: process.version,
      environment: CONFIG.NODE_ENV,
      uptimeSeconds: Math.floor(process.uptime()),
      memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
    },
    storage: {
      dbSizeBytes: fileSize(DB_PATH),
      disk,
    },
  };
}

/** تنظیمات مؤثر سامانه (فقط‌خواندنی). این مقادیر در کد/محیط تعریف می‌شوند، نه در دیتابیس. */
export function getEffectiveSettings() {
  return {
    editable: false as const,
    note: 'این مقادیر از کد و فایل .env خوانده می‌شوند. برای تغییر، فایل تنظیمات سرور را عوض کرده و سرویس را دوباره راه‌اندازی کنید.',
    groups: [
      {
        title: 'اعتبار آگهی‌ها',
        items: [
          { label: 'مدت اعتبار آگهی پیدا‌شده', value: `${CONFIG.FOUND_ITEM_TTL_DAYS} روز` },
          { label: 'مدت اعتبار هشدار گمشده', value: `${CONFIG.LOST_ALERT_TTL_DAYS} روز` },
          { label: 'هشدار نزدیک انقضا', value: `${CONFIG.NEAR_EXPIRY_HOURS} ساعت مانده` },
        ],
      },
      {
        title: 'امنیت احراز مالکیت',
        items: [{ label: 'حداکثر پاسخ اشتباه پیش از قفل دائمی', value: `${CONFIG.MAX_WRONG_OWNERSHIP_ATTEMPTS} بار` }],
      },
      {
        title: 'ورود کاربران',
        items: [
          { label: 'اعتبار کد پیامکی', value: `${CONFIG.OTP_EXPIRY_MINUTES} دقیقه` },
          { label: 'فاصله‌ی دو درخواست کد', value: `${CONFIG.OTP_COOLDOWN_SECONDS} ثانیه` },
          { label: 'مدت نشست کاربر', value: `${CONFIG.SESSION_TTL_DAYS} روز` },
          { label: 'ارائه‌دهنده‌ی پیامک', value: CONFIG.SMS_PROVIDER },
          { label: 'کلید API پیامک', value: CONFIG.KAVENEGAR_API_KEY ? 'تنظیم شده (نمایش داده نمی‌شود)' : 'تنظیم نشده' },
        ],
      },
      {
        title: 'عمومی',
        items: [
          { label: 'آدرس عمومی سایت', value: CONFIG.PUBLIC_SITE_URL },
          { label: 'حداکثر حجم تصویر', value: `${Math.round(CONFIG.MAX_IMAGE_UPLOAD_BYTES / 1024 / 1024)} مگابایت` },
          { label: 'داده‌ی نمایشی (demo)', value: CONFIG.SEED_DEMO_DATA ? 'فعال' : 'غیرفعال' },
        ],
      },
    ],
  };
}

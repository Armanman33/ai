import React from 'react';
import { RefreshCw } from 'lucide-react';
import { useAdminQuery } from '../hooks';
import { Badge, Button, Card, CardTitle, DateTime, ErrorState, KV, PageHeader, Skeleton, fmtNum, type Tone } from '../ui';

interface Health {
  checkedAt: string;
  services: { key: string; label: string; status: 'ok' | 'degraded' | 'down' | 'not_configured'; detail: string }[];
  runtime: { nodeVersion: string; environment: string; uptimeSeconds: number; memoryMb: number };
  storage: { dbSizeBytes: number | null; disk: { freeBytes: number; totalBytes: number } | null };
}

interface Settings {
  note: string;
  groups: { title: string; items: { label: string; value: string }[] }[];
}

const STATUS: Record<string, { tone: Tone; text: string }> = {
  ok: { tone: 'success', text: 'سالم' },
  degraded: { tone: 'warn', text: 'نیازمند توجه' },
  down: { tone: 'danger', text: 'مشکل' },
  not_configured: { tone: 'neutral', text: 'پیاده‌سازی نشده' },
};

const mb = (bytes: number | null | undefined) => (bytes === null || bytes === undefined ? '—' : `${fmtNum(Math.round((bytes / 1024 / 1024) * 10) / 10)} مگابایت`);
const gb = (bytes: number) => `${fmtNum(Math.round((bytes / 1024 / 1024 / 1024) * 10) / 10)} گیگابایت`;

// بخش‌هایی که در پرامپت پنل خواسته شده ولی پشتوانه‌ی واقعی در پروژه ندارند؛ به‌جای دکمه‌ی الکی، صادقانه اعلام می‌شوند
const NOT_AVAILABLE: { title: string; reason: string }[] = [
  { title: 'مدیریت دسته‌بندی‌ها', reason: 'دسته‌ها در ساختار دیتابیس و کد سایت ثابت‌اند؛ افزودن/حذف دسته نیازمند تغییر ساختار دیتابیس و بخش عمومی سایت است.' },
  { title: 'مدیریت مناطق و نقاط امن', reason: 'مناطق از فایل داده‌ی تهران خوانده می‌شوند و نقاط امن فعلاً فقط داده‌ی اولیه هستند؛ ویرایش از پنل هنوز ساخته نشده.' },
  { title: 'مدیریت محتوا (صفحه‌ها، سؤالات متداول، قوانین)', reason: 'محتوای سایت داخل کد است و صفحه‌ی پویا ندارد؛ بدون تغییر در بخش عمومی سایت ساخت آن ممکن نیست.' },
  { title: 'مدیریت مالی', reason: 'درگاه پرداخت و تراکنشی در سامانه وجود ندارد، پس هیچ آمار مالی واقعی‌ای برای نمایش نیست.' },
  { title: 'پشتیبانی و تیکت', reason: 'کاربران راهی برای ارسال تیکت ندارند و جدول تیکت وجود ندارد.' },
  { title: 'ویرایش تنظیمات از پنل', reason: 'مقادیری مثل مدت اعتبار آگهی داخل کد/محیط تعریف شده‌اند. در این صفحه فقط‌خواندنی نمایش داده می‌شوند تا تغییر ناخواسته‌ای قوانین سایت را خراب نکند.' },
  { title: 'اعلان Push مرورگر و برنامه‌ریزی ارسال', reason: 'Push در پروژه پیاده نشده است. اعلان‌های داخل سایت و پیام همگانی فوری فعال‌اند.' },
  { title: 'ورود دومرحله‌ای (2FA) مدیران', reason: 'هنوز پیاده نشده؛ فعلاً ورود با رمز قوی، قفل موقت، تأیید مجدد رمز برای کارهای حساس و محدودیت نشست فعال است.' },
];

export const SystemPage: React.FC = () => {
  const health = useAdminQuery<Health>('/system/health');
  const settings = useAdminQuery<Settings>('/system/settings');

  if (health.error && !health.data) return <ErrorState message={health.error.message} onRetry={health.reload} />;
  const h = health.data;
  return (
    <div className="space-y-5">
      <PageHeader
        title="وضعیت سامانه"
        subtitle="سلامت سرویس‌ها و تنظیمات مؤثر؛ هیچ کلید یا رمزی در این صفحه نمایش داده نمی‌شود."
        actions={
          <Button onClick={health.reload} loading={health.loading}>
            <RefreshCw className="w-4 h-4" aria-hidden /> بررسی دوباره
          </Button>
        }
      />
      {!h ? (
        <Skeleton className="h-48" />
      ) : (
        <>
          <Card>
            <CardTitle>سرویس‌ها</CardTitle>
            <ul className="divide-y divide-neutral-100">
              {h.services.map((s) => (
                <li key={s.key} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <div className="font-bold text-sm">{s.label}</div>
                    <div className="text-xs text-neutral-500">{s.detail}</div>
                  </div>
                  <Badge tone={STATUS[s.status].tone}>{STATUS[s.status].text}</Badge>
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-neutral-500 mt-2">
              آخرین بررسی: <DateTime value={h.checkedAt} />
            </p>
          </Card>
          <div className="grid md:grid-cols-2 gap-4">
            <Card>
              <CardTitle>اجرا</CardTitle>
              <dl>
                <KV label="محیط">{h.runtime.environment}</KV>
                <KV label="نسخه‌ی Node.js">
                  <span dir="ltr">{h.runtime.nodeVersion}</span>
                </KV>
                <KV label="مدت روشن بودن">{fmtNum(Math.floor(h.runtime.uptimeSeconds / 60))} دقیقه</KV>
                <KV label="حافظه‌ی مصرفی">{mb(h.runtime.memoryMb * 1024 * 1024)}</KV>
              </dl>
            </Card>
            <Card>
              <CardTitle>ذخیره‌سازی</CardTitle>
              <dl>
                <KV label="حجم دیتابیس">{mb(h.storage.dbSizeBytes)}</KV>
                <KV label="فضای آزاد دیسک">{h.storage.disk ? `${gb(h.storage.disk.freeBytes)} از ${gb(h.storage.disk.totalBytes)}` : '—'}</KV>
              </dl>
            </Card>
          </div>
        </>
      )}

      {settings.data && (
        <Card>
          <CardTitle>تنظیمات مؤثر سامانه (فقط‌خواندنی)</CardTitle>
          <p className="text-xs text-neutral-500 mb-3 leading-6">{settings.data.note}</p>
          <div className="grid md:grid-cols-2 gap-4">
            {settings.data.groups.map((g) => (
              <div key={g.title}>
                <div className="text-xs font-bold text-neutral-500 mb-1">{g.title}</div>
                <dl>
                  {g.items.map((i) => (
                    <KV key={i.label} label={i.label}>
                      {i.value}
                    </KV>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card>
        <CardTitle>بخش‌هایی که هنوز فعال نیستند</CardTitle>
        <p className="text-xs text-neutral-500 mb-3 leading-6">این موارد در برنامه‌ی پنل بودند، اما پشتوانه‌ی واقعی در سامانه ندارند. به‌جای نمایش دکمه یا آمار ساختگی، این‌جا صادقانه فهرست شده‌اند.</p>
        <ul className="space-y-3">
          {NOT_AVAILABLE.map((n) => (
            <li key={n.title} className="text-sm">
              <div className="font-bold">{n.title}</div>
              <div className="text-xs text-neutral-600 leading-6">{n.reason}</div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
};

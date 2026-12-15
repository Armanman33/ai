import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, Info } from 'lucide-react';
import { useAdminAuth } from '../AdminAuthContext';
import { BarList, Donut, GeoScatter, LineChart, SERIES_COLORS } from '../charts';
import { useAdminQuery } from '../hooks';
import { CATEGORY_LABELS, KIND_LABELS, label } from '../labels';
import { Badge, Card, CardTitle, DateTime, ErrorState, PageHeader, Select, Skeleton, StatCard, fmtNum, fmtPct } from '../ui';

interface Dashboard {
  range: { days: number };
  counters: {
    users: { total: number; newToday: number; new7days: number; new30days: number; active30days: number; suspended: number };
    items: { total: number; active: number; expired: number; claimed: number; delivered: number; removed: number };
    alerts: { total: number; active: number; expired: number; resolved: number };
    claims: { total: number; pendingReview: number; verified: number; rejected: number; cancelled: number };
    deliveries: { total: number; delivered: number; inProgress: number; stalled: number };
    reports: { total: number; unreviewed: number; inReview: number; resolved: number };
  };
  successRate: number | null;
  series: { dates: string[]; signups: number[]; items: number[]; alerts: number[]; claims: number[]; reports: number[]; deliveries: number[] };
  byCategory: { category: string; total: number; delivered: number }[];
  topAreas: { area: string; count: number }[];
  geoPoints: { lat: number; lng: number; count: number }[];
  recentActivity: { kind: string; at: string; label: string; ref: string }[];
  attention: { id: string; severity: 'info' | 'warn' | 'critical'; title: string; count: number; link: string }[];
}

const SEVERITY = {
  critical: { tone: 'danger' as const, icon: AlertTriangle, text: 'بحرانی' },
  warn: { tone: 'warn' as const, icon: AlertTriangle, text: 'نیازمند توجه' },
  info: { tone: 'info' as const, icon: Info, text: 'اطلاع' },
};

export const DashboardPage: React.FC = () => {
  const [days, setDays] = useState('30');
  const [demo, setDemo] = useState(false);
  const { can } = useAdminAuth();
  const nav = useNavigate();
  const { data, loading, error, reload } = useAdminQuery<Dashboard>('/dashboard', { days, includeDemo: demo ? '1' : undefined });

  const to = (path: string, perm: string) => (can(perm) ? () => nav(path) : undefined);

  return (
    <div className="space-y-5">
      <PageHeader
        title="داشبورد مدیریت"
        subtitle="آمار واقعی سامانه بر اساس روز تهران"
        actions={
          <>
            <label className="flex items-center gap-2 text-xs text-neutral-600">
              <input type="checkbox" checked={demo} onChange={(e) => setDemo(e.target.checked)} />
              شامل داده‌ی نمایشی
            </label>
            <Select
              aria-label="بازه‌ی زمانی"
              className="!w-auto"
              value={days}
              onChange={(e) => setDays(e.target.value)}
              options={[
                { value: '7', label: '۷ روز اخیر' },
                { value: '30', label: '۳۰ روز اخیر' },
                { value: '90', label: '۹۰ روز اخیر' },
                { value: '365', label: 'یک سال اخیر' },
              ]}
            />
          </>
        }
      />

      {error && !data ? (
        <Card>
          <ErrorState message={error.message} onRetry={reload} />
        </Card>
      ) : !data ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" role="status" aria-label="در حال بارگذاری">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <div className={loading ? 'opacity-60 transition-opacity space-y-5' : 'space-y-5'}>
          {data.attention.length > 0 && (
            <Card>
              <CardTitle>نیازمند توجه</CardTitle>
              <ul className="grid gap-2 sm:grid-cols-2">
                {data.attention.map((a) => {
                  const S = SEVERITY[a.severity];
                  return (
                    <li key={a.id}>
                      <Link to={a.link} className="flex items-center gap-3 rounded-xl border border-neutral-200 hover:border-neutral-400 px-3 py-2.5 text-sm">
                        <S.icon className={a.severity === 'critical' ? 'w-5 h-5 text-red-600' : a.severity === 'warn' ? 'w-5 h-5 text-amber-600' : 'w-5 h-5 text-sky-600'} aria-hidden />
                        <span className="flex-1 font-bold">{a.title}</span>
                        <Badge tone={S.tone}>{fmtNum(a.count)}</Badge>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="کل کاربران" value={fmtNum(data.counters.users.total)} hint={`جدید: امروز ${fmtNum(data.counters.users.newToday)}، هفته ${fmtNum(data.counters.users.new7days)}، ماه ${fmtNum(data.counters.users.new30days)}`} onClick={to('/admin/users', 'users.view')} />
            <StatCard label="کاربران فعال (۳۰ روز)" value={fmtNum(data.counters.users.active30days)} hint="دارای حداقل یک ورود" />
            <StatCard label="کل آگهی‌های پیدا‌شده" value={fmtNum(data.counters.items.total)} hint={`${fmtNum(data.counters.items.active)} فعال، ${fmtNum(data.counters.items.expired)} منقضی`} onClick={to('/admin/items', 'items.view')} />
            <StatCard label="هشدارهای گمشده‌ی فعال" value={fmtNum(data.counters.alerts.active)} hint={`از ${fmtNum(data.counters.alerts.total)} هشدار ثبت‌شده`} onClick={to('/admin/alerts', 'alerts.view')} />
            <StatCard label="درخواست‌های مالکیت" value={fmtNum(data.counters.claims.total)} hint={`${fmtNum(data.counters.claims.pendingReview)} در انتظار، ${fmtNum(data.counters.claims.verified)} تأییدشده`} onClick={to('/admin/claims', 'claims.view')} />
            <StatCard label="تحویل موفق" value={fmtNum(data.counters.deliveries.delivered)} hint={`${fmtNum(data.counters.deliveries.inProgress)} در جریان`} onClick={to('/admin/deliveries', 'deliveries.view')} />
            <StatCard label="تحویل معطل‌مانده" value={fmtNum(data.counters.deliveries.stalled)} hint="بیش از ۷۲ ساعت بدون پیشرفت" tone={data.counters.deliveries.stalled > 0 ? 'warn' : undefined} onClick={to('/admin/deliveries?stalled=1', 'deliveries.view')} />
            <StatCard label="گزارش بررسی‌نشده" value={fmtNum(data.counters.reports.unreviewed)} hint={`از ${fmtNum(data.counters.reports.total)} گزارش`} tone={data.counters.reports.unreviewed > 0 ? 'danger' : undefined} onClick={to('/admin/reports?stage=new', 'reports.view')} />
          </div>

          <div className="grid lg:grid-cols-3 gap-4">
            <Card className="lg:col-span-2">
              <CardTitle>روند ثبت‌نام و آگهی‌ها</CardTitle>
              <LineChart
                ariaLabel="نمودار روزانه ثبت‌نام، آگهی، هشدار و ادعا"
                dates={data.series.dates}
                series={[
                  { name: 'ثبت‌نام', values: data.series.signups, color: SERIES_COLORS[0] },
                  { name: 'آگهی پیدا‌شده', values: data.series.items, color: SERIES_COLORS[1] },
                  { name: 'هشدار گمشده', values: data.series.alerts, color: SERIES_COLORS[2] },
                  { name: 'ادعای مالکیت', values: data.series.claims, color: SERIES_COLORS[4] },
                ]}
              />
            </Card>
            <Card>
              <CardTitle>وضعیت آگهی‌ها</CardTitle>
              <Donut
                ariaLabel="توزیع وضعیت آگهی‌ها"
                parts={[
                  { label: 'فعال', value: data.counters.items.active, color: '#10B981' },
                  { label: 'در حال تحویل', value: data.counters.items.claimed, color: '#EAB308' },
                  { label: 'تحویل‌شده', value: data.counters.items.delivered, color: '#0A0A0A' },
                  { label: 'منقضی', value: data.counters.items.expired, color: '#a3a3a3' },
                  { label: 'حذف‌شده', value: data.counters.items.removed, color: '#EF4444' },
                ]}
              />
              <div className="mt-4 text-xs text-neutral-600">
                نرخ موفقیت تحویل: <b className="text-neutral-900">{fmtPct(data.successRate)}</b>
              </div>
            </Card>
          </div>

          <div className="grid lg:grid-cols-3 gap-4">
            <Card className="lg:col-span-2">
              <CardTitle>تحویل‌های موفق و گزارش‌های تخلف</CardTitle>
              <LineChart
                height={180}
                ariaLabel="نمودار روزانه تحویل موفق و گزارش تخلف"
                dates={data.series.dates}
                series={[
                  { name: 'تحویل موفق', values: data.series.deliveries, color: SERIES_COLORS[4] },
                  { name: 'گزارش تخلف', values: data.series.reports, color: SERIES_COLORS[3] },
                ]}
              />
            </Card>
            <Card>
              <CardTitle>آگهی‌ها به تفکیک دسته</CardTitle>
              <BarList rows={data.byCategory.map((c) => ({ label: label(CATEGORY_LABELS, c.category), value: c.total, secondary: `${fmtNum(c.delivered)} تحویل` }))} />
            </Card>
          </div>

          <div className="grid lg:grid-cols-3 gap-4">
            <Card>
              <CardTitle>پرتکرارترین مناطق</CardTitle>
              <BarList color="#0A0A0A" rows={data.topAreas.map((a) => ({ label: a.area, value: a.count }))} />
            </Card>
            <Card>
              <CardTitle>پراکندگی جغرافیایی آگهی‌ها</CardTitle>
              <GeoScatter points={data.geoPoints} />
            </Card>
            <Card>
              <CardTitle>آخرین فعالیت‌ها</CardTitle>
              {data.recentActivity.length === 0 ? (
                <p className="text-sm text-neutral-500">فعالیتی ثبت نشده است.</p>
              ) : (
                <ul className="space-y-2.5">
                  {data.recentActivity.map((a, i) => (
                    <li key={`${a.kind}-${a.ref}-${i}`} className="flex items-start justify-between gap-2 text-sm">
                      <div className="min-w-0">
                        <div className="font-bold">{label(KIND_LABELS, a.kind)}</div>
                        <div className="text-xs text-neutral-500 truncate">{a.label}</div>
                      </div>
                      <span className="text-[11px] text-neutral-500 shrink-0">
                        <DateTime value={a.at} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
};

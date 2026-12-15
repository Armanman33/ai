import React, { useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { BarList, LineChart, SERIES_COLORS } from '../charts';
import { useAdminQuery } from '../hooks';
import { CATEGORY_LABELS, label } from '../labels';
import { Badge, Card, CardTitle, ErrorState, Field, PageHeader, Select, Skeleton, TextInput, fmtNum, fmtPct } from '../ui';

interface Metrics {
  signups: number; items: number; alerts: number; claims: number; claimsVerified: number; deliveriesCompleted: number; reports: number;
  activeUsers: number; avgResolutionHours: number | null; signupToAd: number | null;
  successRate?: number | null; lostFoundRatio?: number | null;
}
interface Analytics {
  range: { from: string; to: string };
  filtersNote: string;
  current: Metrics;
  previous: Metrics | null;
  series: { dates: string[]; signups: number[]; items: number[]; alerts: number[]; reports: number[] };
  byCategory: { category: string; items: number; delivered: number; alerts: number; successRate: number | null }[];
  topAreas: { area: string; count: number }[];
  unavailable: { visitors: boolean; revenue: boolean };
  definitions: { key: string; text: string }[];
}

const Delta: React.FC<{ cur: number | null | undefined; prev: number | null | undefined }> = ({ cur, prev }) => {
  if (cur === null || cur === undefined || prev === null || prev === undefined) return null;
  if (prev === 0 && cur === 0) return <span className="text-neutral-400 inline-flex items-center gap-0.5 text-[11px]"><Minus className="w-3 h-3" />بدون تغییر</span>;
  if (prev === 0) return <span className="text-emerald-600 text-[11px] font-bold">جدید</span>;
  const pct = Math.round(((cur - prev) / prev) * 100);
  if (pct === 0) return <span className="text-neutral-400 text-[11px]">بدون تغییر</span>;
  const up = pct > 0;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[11px] font-bold ${up ? 'text-emerald-600' : 'text-red-600'}`}>
      {up ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
      {fmtPct(Math.abs(pct))}
    </span>
  );
};

export const AnalyticsPage: React.FC = () => {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [category, setCategory] = useState('');
  const [area, setArea] = useState('');
  const [demo, setDemo] = useState(false);
  const { data, loading, error, reload } = useAdminQuery<Analytics>('/analytics', {
    from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
    to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined,
    category,
    area,
    includeDemo: demo ? '1' : undefined,
  });

  const rows: { key: keyof Metrics; label: string; fmt?: (n: number | null) => string }[] = [
    { key: 'signups', label: 'ثبت‌نام جدید' },
    { key: 'activeUsers', label: 'کاربر فعال' },
    { key: 'items', label: 'آگهی پیدا‌شده' },
    { key: 'alerts', label: 'هشدار گمشده' },
    { key: 'claims', label: 'ادعای مالکیت' },
    { key: 'claimsVerified', label: 'ادعای تأییدشده' },
    { key: 'deliveriesCompleted', label: 'تحویل موفق' },
    { key: 'reports', label: 'گزارش تخلف' },
    { key: 'successRate', label: 'نرخ موفقیت تحویل', fmt: fmtPct },
    { key: 'avgResolutionHours', label: 'میانگین زمان حل (ساعت)' },
    { key: 'lostFoundRatio', label: 'نسبت گمشده به پیدا‌شده' },
    { key: 'signupToAd', label: 'تبدیل ثبت‌نام به ثبت آگهی', fmt: fmtPct },
  ];

  return (
    <div className="space-y-5">
      <PageHeader title="تحلیل و گزارش‌گیری" subtitle="مقایسه‌ی بازه‌ی انتخابی با بازه‌ی هم‌اندازه‌ی قبل از آن" />
      <Card>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <Field label="از تاریخ">
            <TextInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="تا تاریخ">
            <TextInput type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <Field label="دسته‌بندی">
            <Select placeholder="همه" value={category} onChange={(e) => setCategory(e.target.value)} options={Object.entries(CATEGORY_LABELS).map(([value, l]) => ({ value, label: l }))} />
          </Field>
          <Field label="منطقه (نام دقیق)">
            <TextInput value={area} onChange={(e) => setArea(e.target.value)} placeholder="مثلاً ونک" />
          </Field>
          <label className="flex items-center gap-2 text-xs text-neutral-600 pb-3">
            <input type="checkbox" checked={demo} onChange={(e) => setDemo(e.target.checked)} />
            شامل داده‌ی نمایشی
          </label>
        </div>
        <p className="text-[11px] text-neutral-500 mt-2">پیش‌فرض: ۳۰ روز اخیر. {data?.filtersNote}</p>
      </Card>

      {error && !data ? (
        <Card>
          <ErrorState message={error.message} onRetry={reload} />
        </Card>
      ) : !data ? (
        <Skeleton className="h-64" />
      ) : (
        <div className={loading ? 'opacity-60 transition-opacity space-y-5' : 'space-y-5'}>
          <Card padded={false}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-neutral-500 bg-neutral-50 border-b border-neutral-200">
                    <th className="text-start font-bold px-4 py-2.5">شاخص</th>
                    <th className="text-start font-bold px-4 py-2.5">بازه‌ی انتخابی</th>
                    <th className="text-start font-bold px-4 py-2.5">بازه‌ی قبلی</th>
                    <th className="text-start font-bold px-4 py-2.5">تغییر</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const cur = data.current[r.key] as number | null | undefined;
                    const prev = data.previous ? (data.previous[r.key] as number | null | undefined) : undefined;
                    const f = r.fmt ?? fmtNum;
                    return (
                      <tr key={r.key} className="border-b border-neutral-100 last:border-0">
                        <td className="px-4 py-2.5 font-bold">{r.label}</td>
                        <td className="px-4 py-2.5">{f(cur ?? null)}</td>
                        <td className="px-4 py-2.5 text-neutral-500">{data.previous ? f(prev ?? null) : '—'}</td>
                        <td className="px-4 py-2.5">
                          <Delta cur={cur} prev={prev} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <Card>
            <CardTitle>روند روزانه</CardTitle>
            <LineChart
              ariaLabel="روند روزانه ثبت‌نام، آگهی، هشدار و گزارش"
              dates={data.series.dates}
              series={[
                { name: 'ثبت‌نام', values: data.series.signups, color: SERIES_COLORS[0] },
                { name: 'آگهی', values: data.series.items, color: SERIES_COLORS[1] },
                { name: 'هشدار', values: data.series.alerts, color: SERIES_COLORS[2] },
                { name: 'گزارش', values: data.series.reports, color: SERIES_COLORS[3] },
              ]}
            />
          </Card>

          <div className="grid lg:grid-cols-2 gap-4">
            <Card padded={false}>
              <div className="p-4 pb-2">
                <CardTitle>عملکرد دسته‌بندی‌ها</CardTitle>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-xs text-neutral-500 bg-neutral-50 border-y border-neutral-200">
                      <th className="text-start px-4 py-2">دسته</th>
                      <th className="text-start px-4 py-2">آگهی</th>
                      <th className="text-start px-4 py-2">هشدار</th>
                      <th className="text-start px-4 py-2">تحویل</th>
                      <th className="text-start px-4 py-2">موفقیت</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.byCategory.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-neutral-500">
                          داده‌ای در این بازه نیست.
                        </td>
                      </tr>
                    )}
                    {data.byCategory.map((c) => (
                      <tr key={c.category} className="border-b border-neutral-100 last:border-0">
                        <td className="px-4 py-2 font-bold">{label(CATEGORY_LABELS, c.category)}</td>
                        <td className="px-4 py-2">{fmtNum(c.items)}</td>
                        <td className="px-4 py-2">{fmtNum(c.alerts)}</td>
                        <td className="px-4 py-2">{fmtNum(c.delivered)}</td>
                        <td className="px-4 py-2">{fmtPct(c.successRate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
            <Card>
              <CardTitle>مناطق پرتکرار</CardTitle>
              <BarList color="#0A0A0A" rows={data.topAreas.map((a) => ({ label: a.area, value: a.count }))} />
            </Card>
          </div>

          <Card>
            <CardTitle>داده‌هایی که سامانه هنوز ثبت نمی‌کند</CardTitle>
            <ul className="space-y-1.5 text-sm text-neutral-700">
              {data.unavailable.visitors && (
                <li className="flex items-center gap-2">
                  <Badge tone="neutral">در دسترس نیست</Badge> بازدیدکننده و نرخ تبدیل بازدید به ثبت‌نام — سامانه بازدید را ثبت نمی‌کند.
                </li>
              )}
              {data.unavailable.revenue && (
                <li className="flex items-center gap-2">
                  <Badge tone="neutral">در دسترس نیست</Badge> درآمد و تراکنش مالی — درگاه پرداخت در سامانه وجود ندارد.
                </li>
              )}
            </ul>
          </Card>

          <Card>
            <CardTitle>تعریف شاخص‌ها</CardTitle>
            <dl className="space-y-1.5 text-xs text-neutral-600 leading-6">
              {data.definitions.map((d) => (
                <div key={d.key}>{d.text}</div>
              ))}
            </dl>
          </Card>
        </div>
      )}
    </div>
  );
};

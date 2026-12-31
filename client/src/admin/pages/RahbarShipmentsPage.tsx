import React, { useMemo, useState } from 'react';
import { ExternalLink, PackageSearch, RefreshCw, Search } from 'lucide-react';
import { Badge, Button, Card, CardTitle, EmptyState, PageHeader, Skeleton, fmtNum } from '../ui';
import { SHIPMENT_STATUS_LABELS, useRahbarOverview } from './rahbarShared';

export const RahbarShipmentsPage: React.FC = () => {
  const { loading, res, load } = useRahbarOverview();
  const [tenantFilter, setTenantFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [q, setQ] = useState('');

  const data = res?.data;
  const shipments = useMemo(() => data?.recentShipments ?? [], [data]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return shipments.filter((s) => {
      if (tenantFilter !== 'ALL' && s.tenantId !== tenantFilter) return false;
      if (statusFilter === 'DELAYED' && !s.isDelayed) return false;
      if (statusFilter === 'DELIVERED' && s.currentStatus !== 'DELIVERED') return false;
      if (statusFilter === 'ACTIVE' && (s.currentStatus === 'DELIVERED' || s.currentStatus === 'CANCELLED')) return false;
      if (term) {
        const hay = `${s.trackingCode} ${s.externalWaybillCode || ''} ${s.tenantName} ${s.originCity} ${s.destinationCity}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [shipments, tenantFilter, statusFilter, q]);

  const delayedCount = shipments.filter((s) => s.isDelayed).length;
  const deliveredCount = shipments.filter((s) => s.currentStatus === 'DELIVERED').length;

  return (
    <div className="space-y-5">
      <PageHeader
        title="محموله‌های ره‌بار"
        subtitle="فهرست آخرین محموله‌های ثبت‌شده از سوی شرکت‌های باربری متصل (شماره‌های تماس برای حفظ حریم خصوصی ماسک شده‌اند)."
        actions={
          <Button onClick={load} loading={loading}>
            <RefreshCw className="w-4 h-4" aria-hidden /> بروزرسانی
          </Button>
        }
      />

      {loading && !res ? (
        <Skeleton className="h-56" />
      ) : !res?.available || !data ? (
        <Card>
          <EmptyState
            title="سرویس ره‌بار در دسترس نیست"
            hint={res?.reason || 'اطمینان حاصل کنید سرویس ره‌بار روشن و کلید اتصال تنظیم شده باشد.'}
          />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Card>
              <div className="text-xs text-neutral-500">کل محموله‌های سامانه</div>
              <div className="text-2xl font-black mt-1 text-neutral-900">{fmtNum(data.totalShipments)}</div>
            </Card>
            <Card>
              <div className="text-xs text-neutral-500">نمایش داده‌شده (۵۰ مورد اخیر)</div>
              <div className="text-2xl font-black mt-1 text-neutral-900">{fmtNum(shipments.length)}</div>
            </Card>
            <Card>
              <div className="text-xs text-neutral-500">تحویل‌شده (در اخیر)</div>
              <div className="text-2xl font-black mt-1 text-neutral-900">{fmtNum(deliveredCount)}</div>
            </Card>
            <Card>
              <div className="text-xs text-neutral-500">دارای تأخیر (در اخیر)</div>
              <div className={`text-2xl font-black mt-1 ${delayedCount > 0 ? 'text-red-600' : 'text-neutral-900'}`}>
                {fmtNum(delayedCount)}
              </div>
            </Card>
          </div>

          <Card>
            <div className="flex flex-wrap items-center gap-3 mb-4">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-neutral-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="جست‌وجو: کد رهگیری ۱۲ رقمی، شماره بارنامه، شهر یا شرکت..."
                  className="w-full rounded-xl border border-neutral-300 bg-white ps-9 pe-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <select
                value={tenantFilter}
                onChange={(e) => setTenantFilter(e.target.value)}
                className="rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-bold"
              >
                <option value="ALL">همه شرکت‌های باربری</option>
                {data.tenants.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-bold"
              >
                <option value="ALL">همه وضعیت‌ها</option>
                <option value="ACTIVE">در جریان</option>
                <option value="DELIVERED">تحویل‌شده</option>
                <option value="DELAYED">دارای تأخیر</option>
              </select>
            </div>

            <CardTitle>آخرین محموله‌ها ({fmtNum(filtered.length)})</CardTitle>

            {filtered.length === 0 ? (
              <EmptyState
                title="محموله‌ای یافت نشد"
                hint="با فیلترهای فعلی محموله‌ای ثبت نشده است."
              />
            ) : (
              <div className="overflow-x-auto mt-3">
                <table className="w-full text-sm text-right border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-200 text-xs text-neutral-500">
                      <th className="py-2.5 px-2">کد رهگیری / بارنامه</th>
                      <th className="py-2.5 px-2">شرکت باربری</th>
                      <th className="py-2.5 px-2">مسیر</th>
                      <th className="py-2.5 px-2">وضعیت</th>
                      <th className="py-2.5 px-2">گیرنده / راننده</th>
                      <th className="py-2.5 px-2">آخرین رویداد</th>
                      <th className="py-2.5 px-2">مشاهده</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {filtered.map((s) => {
                      const st = SHIPMENT_STATUS_LABELS[s.currentStatus] || { label: s.currentStatus, tone: 'neutral' as const };
                      return (
                        <tr key={s.id} className="hover:bg-emerald-50/40">
                          <td className="py-3 px-2">
                            <div className="font-mono font-bold text-neutral-900" dir="ltr">{s.trackingCode}</div>
                            {s.externalWaybillCode && (
                              <div className="text-[11px] text-neutral-500">رسید: {s.externalWaybillCode}</div>
                            )}
                          </td>
                          <td className="py-3 px-2">
                            <div className="font-bold">{s.tenantName}</div>
                            <div className="text-[11px] text-neutral-400 font-mono" dir="ltr">{s.tenantSlug}</div>
                          </td>
                          <td className="py-3 px-2">
                            <div className="font-bold text-neutral-800">{s.originCity} ← {s.destinationCity}</div>
                            <div className="text-[11px] text-neutral-500">{fmtNum(s.packageCount)} بسته</div>
                          </td>
                          <td className="py-3 px-2">
                            <div className="flex flex-wrap items-center gap-1">
                              <Badge tone={st.tone}>{st.label}</Badge>
                              {s.isDelayed && <Badge tone="danger">تأخیر</Badge>}
                            </div>
                            {s.delayReason && (
                              <div className="text-[11px] text-red-600 mt-0.5 max-w-[180px] truncate" title={s.delayReason}>
                                {s.delayReason}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-2 text-xs text-neutral-600">
                            <div>مشتری: <span dir="ltr" className="font-mono">{s.receiverPhoneMasked}</span></div>
                            <div>راننده: <span dir="ltr" className="font-mono">{s.driverPhoneMasked}</span></div>
                          </td>
                          <td className="py-3 px-2 text-xs text-neutral-500 whitespace-nowrap">
                            {s.lastEventAtJalali}
                          </td>
                          <td className="py-3 px-2">
                            <a
                              href={`/tracking#code=${s.trackingCode}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:text-emerald-900 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50/60"
                            >
                              <PackageSearch className="w-3.5 h-3.5" /> رهگیری
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
};

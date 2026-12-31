import React, { useMemo, useState } from 'react';
import { MessageSquareText, RefreshCw, Send, Truck, User } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { adminPost } from '../adminApi';
import { Badge, Button, Card, CardTitle, EmptyState, PageHeader, Skeleton, fmtNum } from '../ui';
import { useRahbarOverview } from './rahbarShared';

export const RahbarSmsPage: React.FC = () => {
  const { showToast } = useToast();
  const { loading, res, load } = useRahbarOverview();
  const [flushing, setFlushing] = useState(false);
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'CUSTOMER' | 'DRIVER'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SENT' | 'PENDING' | 'FAILED'>('ALL');
  const [tenantFilter, setTenantFilter] = useState<string>('ALL');

  const handleFlushSms = async () => {
    setFlushing(true);
    try {
      const json = await adminPost<{ smsFlush?: { sent: number; failed: number; heldForGrace?: number } }>(
        '/rahbar/action',
        { action: 'flush_sms' }
      );
      const s = json.smsFlush;
      showToast(
        s
          ? `صف پیامک ره‌بار پردازش شد: ${fmtNum(s.sent)} ارسال‌شده، ${fmtNum(s.failed)} خطا${s.heldForGrace ? `، ${fmtNum(s.heldForGrace)} در مهلت ویرایش` : ''}.`
          : 'صف پیامک ره‌بار پردازش شد.',
        'success'
      );
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در پردازش صف پیامک ره‌بار', 'error');
    } finally {
      setFlushing(false);
    }
  };

  const data = res?.data;
  const rows = useMemo(() => data?.recentSms ?? [], [data]);

  const filtered = useMemo(() => {
    return rows.filter((m) => {
      if (roleFilter !== 'ALL' && m.recipientRole !== roleFilter) return false;
      if (statusFilter !== 'ALL' && m.status !== statusFilter) return false;
      if (tenantFilter !== 'ALL' && m.tenantId !== tenantFilter) return false;
      return true;
    });
  }, [rows, roleFilter, statusFilter, tenantFilter]);

  const customerSent = data?.smsByRole?.CUSTOMER?.SENT ?? 0;
  const customerPending = data?.smsByRole?.CUSTOMER?.PENDING ?? 0;
  const customerFailed = data?.smsByRole?.CUSTOMER?.FAILED ?? 0;

  const driverSent = data?.smsByRole?.DRIVER?.SENT ?? 0;
  const driverPending = data?.smsByRole?.DRIVER?.PENDING ?? 0;
  const driverFailed = data?.smsByRole?.DRIVER?.FAILED ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="پیامک‌های ره‌بار (باربری)"
        subtitle="صف و گزارش اختصاصی پیامک‌های ارسال‌شده برای مشتریان و رانندگان باربری — کاملاً مجزا از پیامک‌های ورود و اعلان‌های چی‌کجا."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="emerald" onClick={handleFlushSms} loading={flushing} disabled={!res?.available}>
              <Send className="w-4 h-4" aria-hidden /> ارسال صف پیامک
            </Button>
            <Button onClick={load} loading={loading}>
              <RefreshCw className="w-4 h-4" aria-hidden /> بروزرسانی
            </Button>
          </div>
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
          <div className="grid sm:grid-cols-3 gap-4">
            <Card>
              <div className="flex items-center justify-between">
                <div className="text-xs text-neutral-500">مجموع پیامک‌های ره‌بار</div>
                <MessageSquareText className="w-4 h-4 text-neutral-400" />
              </div>
              <div className="text-2xl font-black text-neutral-900 mt-1">
                {fmtNum((data.smsSummary.SENT || 0) + (data.smsSummary.PENDING || 0) + (data.smsSummary.FAILED || 0))}
              </div>
              <div className="text-xs text-neutral-500 mt-1">
                {fmtNum(data.smsSummary.SENT || 0)} ارسال‌شده · {fmtNum(data.smsSummary.PENDING || 0)} در صف
                {(data.smsSummary.FAILED || 0) > 0 && (
                  <span className="text-red-600 font-bold"> · {fmtNum(data.smsSummary.FAILED || 0)} خطا</span>
                )}
              </div>
            </Card>

            <Card>
              <div className="flex items-center justify-between">
                <div className="text-xs text-neutral-500">پیامک‌های مشتری (لینک رهگیری)</div>
                <User className="w-4 h-4 text-neutral-400" />
              </div>
              <div className="text-2xl font-black text-neutral-900 mt-1">
                {fmtNum(customerSent + customerPending + customerFailed)}
              </div>
              <div className="text-xs text-neutral-500 mt-1">
                {fmtNum(customerSent)} ارسال‌شده · {fmtNum(customerPending)} در صف
                {customerFailed > 0 && (
                  <span className="text-red-600 font-bold"> · {fmtNum(customerFailed)} خطا</span>
                )}
              </div>
            </Card>

            <Card>
              <div className="flex items-center justify-between">
                <div className="text-xs text-neutral-500">پیامک‌های راننده (لینک جاده‌ای)</div>
                <Truck className="w-4 h-4 text-neutral-400" />
              </div>
              <div className="text-2xl font-black text-neutral-900 mt-1">
                {fmtNum(driverSent + driverPending + driverFailed)}
              </div>
              <div className="text-xs text-neutral-500 mt-1">
                {fmtNum(driverSent)} ارسال‌شده · {fmtNum(driverPending)} در صف
                {driverFailed > 0 && (
                  <span className="text-red-600 font-bold"> · {fmtNum(driverFailed)} خطا</span>
                )}
              </div>
            </Card>
          </div>

          <Card>
            <div className="flex flex-wrap items-center gap-3 mb-4">
              <div className="inline-flex rounded-xl border border-neutral-200 bg-neutral-100 p-1 text-xs font-bold">
                {(['ALL', 'CUSTOMER', 'DRIVER'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRoleFilter(r)}
                    className={`px-3 py-1.5 rounded-lg transition-colors ${
                      roleFilter === r ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    {r === 'ALL' ? 'همه گیرندگان' : r === 'CUSTOMER' ? 'مشتریان' : 'رانندگان'}
                  </button>
                ))}
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'SENT' | 'PENDING' | 'FAILED')}
                className="rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-bold"
              >
                <option value="ALL">همه وضعیت‌ها</option>
                <option value="SENT">ارسال‌شده</option>
                <option value="PENDING">در صف / مهلت ویرایش</option>
                <option value="FAILED">ناموفق (خطا)</option>
              </select>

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
            </div>

            <CardTitle>آخرین پیامک‌های باربری ({fmtNum(filtered.length)})</CardTitle>
            <p className="text-[11px] text-neutral-500 mt-1 mb-3">
              متن کامل پیامک و لینک اختصاصی راننده برای حفظ امنیت در این جدول نمایش داده نمی‌شود و شماره‌ها ماسک شده‌اند.
            </p>

            {filtered.length === 0 ? (
              <EmptyState title="پیامکی با این فیلتر ثبت نشده است" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-right border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-200 text-xs text-neutral-500">
                      <th className="py-2.5 px-2">گیرنده</th>
                      <th className="py-2.5 px-2">شرکت باربری</th>
                      <th className="py-2.5 px-2">کد رهگیری</th>
                      <th className="py-2.5 px-2">وضعیت</th>
                      <th className="py-2.5 px-2">سرویس‌دهنده / تلاش</th>
                      <th className="py-2.5 px-2">زمان ثبت / ارسال</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {filtered.map((m) => (
                      <tr key={m.id} className="hover:bg-emerald-50/40">
                        <td className="py-3 px-2">
                          <div className="flex items-center gap-1.5">
                            <Badge tone={m.recipientRole === 'DRIVER' ? 'info' : 'neutral'}>
                              {m.recipientRole === 'DRIVER' ? 'راننده' : 'مشتری'}
                            </Badge>
                            <span dir="ltr" className="font-mono text-xs text-neutral-700">{m.recipientPhoneMasked}</span>
                          </div>
                        </td>
                        <td className="py-3 px-2 font-bold">{m.tenantName}</td>
                        <td className="py-3 px-2">
                          {m.trackingCode ? (
                            <span dir="ltr" className="font-mono text-xs font-bold">{m.trackingCode}</span>
                          ) : (
                            <span className="text-xs text-neutral-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-2">
                          <Badge tone={m.status === 'SENT' ? 'success' : m.status === 'FAILED' ? 'danger' : 'info'}>
                            {m.status === 'SENT' ? 'ارسال‌شده' : m.status === 'FAILED' ? 'خطا' : 'در صف'}
                          </Badge>
                          {m.lastError && (
                            <div className="text-[11px] text-red-600 mt-0.5 max-w-[220px] truncate" title={m.lastError}>
                              {m.lastError}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-2 text-xs text-neutral-600">
                          <span className="font-mono">{m.provider}</span> · {fmtNum(m.attempts)} تلاش
                        </td>
                        <td className="py-3 px-2 text-xs text-neutral-500 whitespace-nowrap">
                          <div>ثبت: {m.createdAtJalali}</div>
                          {m.sentAtJalali && <div className="text-neutral-900 font-semibold">ارسال: {m.sentAtJalali}</div>}
                        </td>
                      </tr>
                    ))}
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

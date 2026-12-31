import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Check, Copy, ExternalLink, PlusCircle, RefreshCw, Send, Wallet } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { adminGet, adminPost } from '../adminApi';
import { Badge, Button, Card, CardTitle, EmptyState, PageHeader, Skeleton, fmtNum } from '../ui';

interface RahbarTenant {
  id: string;
  name: string;
  slug: string;
  status: 'ACTIVE' | 'SUSPENDED';
  supportPhone: string | null;
  creditBalanceRials: string;
  pricePerShipmentRials: string;
  createdAtJalali: string;
  counts: { shipments: number; apiKeys: number; smsOutbox: number; driverMagicLinks: number };
}

interface RahbarOverviewResponse {
  ok: boolean;
  available: boolean;
  reason?: string;
  publicUrl?: string;
  data?: {
    totalTenants: number;
    totalShipments: number;
    smsSummary: Record<string, number>;
    tenants: RahbarTenant[];
  };
}

function formatTomanFromRials(rialsStr: string): string {
  try {
    const toman = BigInt(rialsStr) / 10n;
    return `${fmtNum(Number(toman))} تومان`;
  } catch {
    return '—';
  }
}

export const RahbarOwnerPage: React.FC = () => {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [res, setRes] = useState<RahbarOverviewResponse | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [supportPhone, setSupportPhone] = useState('');
  const [initialCreditToman, setInitialCreditToman] = useState('2000000');
  const [priceToman, setPriceToman] = useState('3000');
  const [createdKey, setCreatedKey] = useState<{ slug: string; rawApiKey: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const json = await adminGet<RahbarOverviewResponse>('/rahbar/overview');
      setRes(json);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در دریافت اطلاعات ره‌بار ۲', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('create');
    try {
      const json = await adminPost<{ ok: boolean; slug: string; rawApiKey: string }>('/rahbar/action', {
        action: 'create_tenant',
        name,
        slug,
        supportPhone: supportPhone || null,
        initialCreditToman: Number(initialCreditToman),
        pricePerShipmentToman: Number(priceToman),
      });
      setCreatedKey({ slug: json.slug, rawApiKey: json.rawApiKey });
      setName('');
      setSlug('');
      setSupportPhone('');
      showToast(`شرکت «${json.slug}» با کلید API اختصاصی ساخته شد.`, 'success');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در ساخت شرکت باربری', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleTopup = async (tenant: RahbarTenant) => {
    setBusyId(`topup:${tenant.id}`);
    try {
      await adminPost('/rahbar/action', {
        action: 'topup',
        tenantId: tenant.id,
        amountToman: 1_000_000,
        note: 'شارژ ۱ میلیون تومانی از پنل مدیریت چی‌کجا',
      });
      showToast(`اعتبار «${tenant.name}» به مبلغ ۱٬۰۰۰٬۰۰۰ تومان شارژ شد.`, 'success');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در شارژ کیف‌پول', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleStatus = async (tenant: RahbarTenant) => {
    setBusyId(`toggle:${tenant.id}`);
    try {
      await adminPost('/rahbar/action', {
        action: 'toggle_status',
        tenantId: tenant.id,
      });
      showToast(
        tenant.status === 'ACTIVE' ? `شرکت «${tenant.name}» تعلیق شد.` : `شرکت «${tenant.name}» فعال شد.`,
        'success'
      );
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در تغییر وضعیت شرکت', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleFlushSms = async () => {
    setBusyId('flush_sms');
    try {
      const json = await adminPost<{ smsFlush?: { sent: number; failed: number; heldForGrace?: number } }>(
        '/rahbar/action',
        { action: 'flush_sms' }
      );
      const s = json.smsFlush;
      showToast(
        s
          ? `صف پیامک بررسی شد: ${fmtNum(s.sent)} ارسال‌شده، ${fmtNum(s.failed)} خطا${s.heldForGrace ? `، ${fmtNum(s.heldForGrace)} در مهلت ویرایش` : ''}.`
          : 'صف پیامک پردازش شد.',
        'success'
      );
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در پردازش صف پیامک', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const data = res?.data;

  return (
    <div className="space-y-5">
      <PageHeader
        title="مدیریت باربری‌ها (پنل مالک ره‌بار ۲)"
        subtitle="تعریف شرکت‌های باربری، صدور کلید API، شارژ کیف‌پول و مدیریت صف پیامک بخش «بارم کجاست؟» به‌صورت یکپارچه."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={handleFlushSms} loading={busyId === 'flush_sms'} disabled={!res?.available}>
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
            title="سرویس ره‌بار ۲ در دسترس نیست"
            hint={res?.reason || 'اطمینان حاصل کنید سرویس ره‌بار ۲ روشن و کلید RAHBAR_OWNER_SECRET در هر دو سرور یکسان باشد.'}
          />
        </Card>
      ) : (
        <>
          {/* KPI Summary */}
          <div className="grid sm:grid-cols-3 gap-4">
            <Card>
              <div className="text-xs text-neutral-500">شرکت‌های باربری متصل</div>
              <div className="text-2xl font-black mt-1">{fmtNum(data.totalTenants)}</div>
            </Card>
            <Card>
              <div className="text-xs text-neutral-500">کل محموله‌های ثبت‌شده</div>
              <div className="text-2xl font-black mt-1 text-emerald-700">{fmtNum(data.totalShipments)}</div>
            </Card>
            <Card>
              <div className="text-xs text-neutral-500">وضعیت صف پیامک (ارسال / در صف / خطا)</div>
              <div className="text-lg font-black mt-1.5 flex items-center gap-2">
                <Badge tone="success">{fmtNum(data.smsSummary.SENT || 0)} ارسال</Badge>
                <Badge tone="warn">{fmtNum(data.smsSummary.PENDING || 0)} در صف</Badge>
                {(data.smsSummary.FAILED || 0) > 0 && (
                  <Badge tone="danger">{fmtNum(data.smsSummary.FAILED || 0)} خطا</Badge>
                )}
              </div>
            </Card>
          </div>

          {/* One-time API Key Banner */}
          {createdKey && (
            <Card className="border-amber-300 bg-amber-50">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-sm font-black text-amber-950">
                    کلید API اختصاصی شرکت «{createdKey.slug}» (فقط همین یک بار نمایش داده می‌شود!)
                  </div>
                  <code
                    dir="ltr"
                    className="inline-block bg-white border border-amber-300 rounded-lg px-3 py-1.5 text-xs font-mono font-bold text-neutral-900 select-all"
                  >
                    {createdKey.rawApiKey}
                  </code>
                </div>
                <Button
                  onClick={() => {
                    void navigator.clipboard.writeText(createdKey.rawApiKey);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {copied ? 'کپی شد' : 'کپی کلید API'}
                </Button>
              </div>
            </Card>
          )}

          {/* Create New Freight Company */}
          <Card>
            <CardTitle>تعریف شرکت باربری جدید</CardTitle>
            <form onSubmit={handleCreateTenant} className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 mt-3">
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="نام باربری (مثلاً: اطلس بار)"
                className="rounded-xl border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none"
              />
              <input
                required
                dir="ltr"
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                placeholder="شناسه انگلیسی (atlas)"
                className="rounded-xl border border-neutral-300 px-3 py-2 text-sm font-mono focus:border-neutral-900 focus:outline-none"
              />
              <input
                dir="ltr"
                value={supportPhone}
                onChange={(e) => setSupportPhone(e.target.value)}
                placeholder="تلفن پشتیبانی (021-...)"
                className="rounded-xl border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none"
              />
              <input
                type="number"
                min={0}
                value={initialCreditToman}
                onChange={(e) => setInitialCreditToman(e.target.value)}
                placeholder="اعتبار اولیه (تومان)"
                className="rounded-xl border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  value={priceToman}
                  onChange={(e) => setPriceToman(e.target.value)}
                  placeholder="تعرفه هر بار (تومان)"
                  className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none"
                />
                <Button type="submit" variant="primary" loading={busyId === 'create'} className="shrink-0">
                  <PlusCircle className="w-4 h-4" /> ایجاد
                </Button>
              </div>
            </form>
          </Card>

          {/* Tenants Table */}
          <Card>
            <CardTitle>فهرست شرکت‌های باربری ({fmtNum(data.tenants.length)})</CardTitle>
            {data.tenants.length === 0 ? (
              <EmptyState title="هنوز شرکتی ثبت نشده است" />
            ) : (
              <div className="overflow-x-auto mt-3">
                <table className="w-full text-sm text-right border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-200 text-xs text-neutral-500">
                      <th className="py-2.5 px-2">شرکت</th>
                      <th className="py-2.5 px-2">وضعیت</th>
                      <th className="py-2.5 px-2">موجودی کیف‌پول</th>
                      <th className="py-2.5 px-2">محموله‌ها / پیامک</th>
                      <th className="py-2.5 px-2">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {data.tenants.map((t) => (
                      <tr key={t.id} className="hover:bg-neutral-50/70">
                        <td className="py-3 px-2">
                          <div className="font-bold flex items-center gap-1.5">
                            <Building2 className="w-4 h-4 text-neutral-500" />
                            <span>{t.name}</span>
                          </div>
                          <div className="text-xs text-neutral-500 mt-0.5 flex items-center gap-2">
                            <span dir="ltr" className="font-mono">{t.slug}</span>
                            {t.supportPhone && <span dir="ltr">· {t.supportPhone}</span>}
                          </div>
                        </td>
                        <td className="py-3 px-2">
                          <Badge tone={t.status === 'ACTIVE' ? 'success' : 'danger'}>
                            {t.status === 'ACTIVE' ? 'فعال' : 'تعلیق‌شده'}
                          </Badge>
                        </td>
                        <td className="py-3 px-2 font-bold">{formatTomanFromRials(t.creditBalanceRials)}</td>
                        <td className="py-3 px-2 text-xs text-neutral-600">
                          {fmtNum(t.counts.shipments)} بار · {fmtNum(t.counts.smsOutbox)} پیامک
                        </td>
                        <td className="py-3 px-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Button
                              small
                              onClick={() => handleTopup(t)}
                              loading={busyId === `topup:${t.id}`}
                            >
                              <Wallet className="w-3.5 h-3.5" /> +۱ میلیون
                            </Button>
                            <Button
                              small
                              variant={t.status === 'ACTIVE' ? 'danger' : 'primary'}
                              onClick={() => handleToggleStatus(t)}
                              loading={busyId === `toggle:${t.id}`}
                            >
                              {t.status === 'ACTIVE' ? 'تعلیق' : 'فعال‌سازی'}
                            </Button>
                            {res.publicUrl && (
                              <a
                                href={`${res.publicUrl}/t/${t.slug}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-bold text-neutral-600 hover:text-neutral-900 px-2 py-1 rounded-lg border border-neutral-200"
                              >
                                <ExternalLink className="w-3.5 h-3.5" /> صفحه شرکت
                              </a>
                            )}
                          </div>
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

import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  MessageSquareText,
  PackageCheck,
  PlusCircle,
  RefreshCw,
  Settings2,
  ShieldAlert,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { adminPost } from '../adminApi';
import { Badge, Button, Card, CardTitle, EmptyState, Field, Modal, PageHeader, Skeleton, TextInput, cx, fmtNum } from '../ui';
import { formatTomanFromRials, notifyRahbarChanged, useRahbarOverview, type RahbarTenant } from './rahbarShared';

type ManageTab = 'wallet' | 'settings' | 'apikeys' | 'danger';
const TOPUP_PRESETS = [500_000, 1_000_000, 5_000_000, 10_000_000];

const LEDGER_LABELS: Record<string, string> = {
  TOPUP: 'شارژ اعتبار',
  SHIPMENT_CHARGE: 'ثبت محموله',
  REFUND: 'بازگشت وجه',
};

export const RahbarOwnerPage: React.FC = () => {
  const { showToast } = useToast();
  const { loading, res, load } = useRahbarOverview();
  const [busyId, setBusyId] = useState<string | null>(null);

  // Create form
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [supportPhone, setSupportPhone] = useState('');
  const [initialCreditToman, setInitialCreditToman] = useState('2000000');
  const [priceToman, setPriceToman] = useState('3000');
  const [createdKey, setCreatedKey] = useState<{ slug: string; rawApiKey: string } | null>(null);
  const [copied, setCopied] = useState(false);

  // Manage company modal
  const [manageTenantId, setManageTenantId] = useState<string | null>(null);
  const [manageTab, setManageTab] = useState<ManageTab>('wallet');
  const [topupAmount, setTopupAmount] = useState('1000000');
  const [topupNote, setTopupNote] = useState('');
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editPriceToman, setEditPriceToman] = useState('3000');
  const [editSmsEnabled, setEditSmsEnabled] = useState(true);
  const [keyLabel, setKeyLabel] = useState('کلید جدید اتصال Sync Agent');
  const [revokeOldKeys, setRevokeOldKeys] = useState(true);
  const [deleteSlugInput, setDeleteSlugInput] = useState('');

  const data = res?.data;
  const selectedTenant = useMemo(
    () => data?.tenants.find((t) => t.id === manageTenantId) ?? null,
    [data, manageTenantId]
  );

  const openManage = (tenant: RahbarTenant, tab: ManageTab) => {
    setManageTenantId(tenant.id);
    setManageTab(tab);
    setTopupAmount('1000000');
    setTopupNote('');
    setEditName(tenant.name);
    setEditPhone(tenant.supportPhone || '');
    try {
      setEditPriceToman(String(BigInt(tenant.pricePerShipmentRials) / 10n));
    } catch {
      setEditPriceToman('3000');
    }
    setEditSmsEnabled(tenant.smsEnabled !== false);
    setKeyLabel('کلید جدید اتصال Sync Agent');
    setRevokeOldKeys(true);
    setDeleteSlugInput('');
  };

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
      notifyRahbarChanged();
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در ساخت شرکت باربری', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleCustomTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTenant) return;
    const amount = Number(topupAmount);
    if (!Number.isFinite(amount) || amount < 1000) {
      showToast('مبلغ شارژ باید حداقل ۱٬۰۰۰ تومان باشد.', 'error');
      return;
    }
    setBusyId('topup');
    try {
      await adminPost('/rahbar/action', {
        action: 'topup',
        tenantId: selectedTenant.id,
        amountToman: amount,
        note: topupNote.trim() || `شارژ ${fmtNum(amount)} تومانی از پنل مدیریت`,
      });
      showToast(`اعتبار «${selectedTenant.name}» به مبلغ ${fmtNum(amount)} تومان شارژ شد.`, 'success');
      setTopupNote('');
      notifyRahbarChanged();
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در شارژ کیف‌پول', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTenant) return;
    setBusyId('update_tenant');
    try {
      await adminPost('/rahbar/action', {
        action: 'update_tenant',
        tenantId: selectedTenant.id,
        name: editName.trim(),
        supportPhone: editPhone.trim() || null,
        pricePerShipmentToman: Number(editPriceToman),
        smsEnabled: editSmsEnabled,
      });
      showToast(`تنظیمات شرکت «${editName.trim()}» ذخیره شد.`, 'success');
      notifyRahbarChanged();
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در ویرایش شرکت', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRotateApiKey = async () => {
    if (!selectedTenant) return;
    setBusyId('rotate_key');
    try {
      const json = await adminPost<{ ok: boolean; slug: string; rawApiKey: string }>('/rahbar/action', {
        action: 'rotate_api_key',
        tenantId: selectedTenant.id,
        revokeOld: revokeOldKeys,
        label: keyLabel.trim() || undefined,
      });
      setCreatedKey({ slug: json.slug, rawApiKey: json.rawApiKey });
      showToast(`کلید API جدید برای «${selectedTenant.name}» صادر شد.`, 'success');
      notifyRahbarChanged();
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در صدور کلید API جدید', 'error');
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
      notifyRahbarChanged();
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در تغییر وضعیت شرکت', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteTenant = async () => {
    if (!selectedTenant) return;
    setBusyId('delete_tenant');
    try {
      await adminPost('/rahbar/action', {
        action: 'delete_tenant',
        tenantId: selectedTenant.id,
        confirmSlug: deleteSlugInput.trim().toLowerCase(),
      });
      showToast(`شرکت «${selectedTenant.name}» حذف شد.`, 'success');
      setManageTenantId(null);
      notifyRahbarChanged();
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در حذف شرکت', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const smsSent = data?.smsSummary.SENT || 0;
  const smsPending = data?.smsSummary.PENDING || 0;
  const smsFailed = data?.smsSummary.FAILED || 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="شرکت‌های باربری و کیف‌پول (ره‌بار)"
        subtitle="تعریف شرکت‌های باربری، صدور کلید API برای ایجنت دفتر، شارژ کیف‌پول و مدیریت وضعیت شرکت‌ها."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/admin/rahbar/shipments"
              className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-bold text-neutral-800 hover:bg-neutral-50"
            >
              <PackageCheck className="w-4 h-4 text-[#102A43]" /> محموله‌ها
            </Link>
            <Link
              to="/admin/rahbar/sms"
              className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-bold text-neutral-800 hover:bg-neutral-50"
            >
              <MessageSquareText className="w-4 h-4 text-[#102A43]" /> پیامک‌های ره‌بار
            </Link>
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
            hint={res?.reason || 'اطمینان حاصل کنید سرویس ره‌بار روشن و کلید RAHBAR_OWNER_SECRET در هر دو سرور یکسان باشد.'}
          />
        </Card>
      ) : (
        <>
          {/* KPI Summary — Clean black numbers, zero pill boxes */}
          <div className="grid sm:grid-cols-3 gap-4">
            <Card>
              <div className="text-xs text-neutral-500">شرکت‌های باربری متصل</div>
              <div className="text-2xl font-black text-neutral-900 mt-1">{fmtNum(data.totalTenants)}</div>
            </Card>
            <Link to="/admin/rahbar/shipments" className="block group">
              <Card className="h-full transition-colors group-hover:border-neutral-400">
                <div className="text-xs text-neutral-500">کل محموله‌های ثبت‌شده</div>
                <div className="text-2xl font-black text-neutral-900 mt-1">{fmtNum(data.totalShipments)}</div>
              </Card>
            </Link>
            <Link to="/admin/rahbar/sms" className="block group">
              <Card className="h-full transition-colors group-hover:border-neutral-400">
                <div className="text-xs text-neutral-500">پیامک‌های ره‌بار (مشتری و راننده)</div>
                <div className="text-2xl font-black text-neutral-900 mt-1">{fmtNum(smsSent + smsPending + smsFailed)}</div>
                <div className="text-xs text-neutral-500 mt-1">
                  {fmtNum(smsSent)} ارسال‌شده · {fmtNum(smsPending)} در صف
                  {smsFailed > 0 && <span className="text-red-600 font-bold"> · {fmtNum(smsFailed)} خطا</span>}
                </div>
              </Card>
            </Link>
          </div>

          {/* One-time API Key Banner */}
          {createdKey && (
            <Card className="border-emerald-300 bg-emerald-50">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-sm font-black text-emerald-950">
                    کلید API اختصاصی شرکت «{createdKey.slug}» (فقط همین یک بار نمایش داده می‌شود!)
                  </div>
                  <code
                    dir="ltr"
                    className="inline-block bg-white border border-emerald-300 rounded-lg px-3 py-1.5 text-xs font-mono font-bold text-neutral-900 select-all"
                  >
                    {createdKey.rawApiKey}
                  </code>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="emerald"
                    onClick={() => {
                      void navigator.clipboard.writeText(createdKey.rawApiKey);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                  >
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {copied ? 'کپی شد' : 'کپی کلید API'}
                  </Button>
                  <Button variant="ghost" onClick={() => setCreatedKey(null)}>بستن</Button>
                </div>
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
                className="rounded-xl border border-neutral-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
              <input
                required
                dir="ltr"
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                placeholder="شناسه انگلیسی (atlas)"
                className="rounded-xl border border-neutral-300 px-3 py-2 text-sm font-mono focus:border-emerald-700 focus:outline-none"
              />
              <input
                dir="ltr"
                value={supportPhone}
                onChange={(e) => setSupportPhone(e.target.value)}
                placeholder="تلفن پشتیبانی (021-...)"
                className="rounded-xl border border-neutral-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
              <input
                type="number"
                min={0}
                value={initialCreditToman}
                onChange={(e) => setInitialCreditToman(e.target.value)}
                placeholder="اعتبار اولیه (تومان)"
                className="rounded-xl border border-neutral-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  value={priceToman}
                  onChange={(e) => setPriceToman(e.target.value)}
                  placeholder="تعرفه هر بار (تومان)"
                  className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
                <Button type="submit" variant="navy" loading={busyId === 'create'} className="shrink-0">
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
                      <th className="py-2.5 px-2">موجودی و تعرفه</th>
                      <th className="py-2.5 px-2">محموله‌ها / پیامک</th>
                      <th className="py-2.5 px-2">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {data.tenants.map((t) => (
                      <tr key={t.id} className="hover:bg-neutral-50/70">
                        <td className="py-3 px-2">
                          <div className="font-bold flex items-center gap-1.5">
                            <Building2 className="w-4 h-4 text-[#102A43]" />
                            <span>{t.name}</span>
                          </div>
                          <div className="text-xs text-neutral-500 mt-0.5 flex items-center gap-2">
                            <span dir="ltr" className="font-mono">{t.slug}</span>
                            {t.supportPhone && <span dir="ltr">· {t.supportPhone}</span>}
                            {t.smsEnabled === false && <span className="text-red-600 font-bold">· پیامک خاموش</span>}
                          </div>
                        </td>
                        <td className="py-3 px-2">
                          <Badge tone={t.status === 'ACTIVE' ? 'success' : 'danger'}>
                            {t.status === 'ACTIVE' ? 'فعال' : 'تعلیق‌شده'}
                          </Badge>
                        </td>
                        <td className="py-3 px-2">
                          <div className="font-bold text-neutral-900">{formatTomanFromRials(t.creditBalanceRials)}</div>
                          <div className="text-[11px] text-neutral-500">
                            تعرفه: {formatTomanFromRials(t.pricePerShipmentRials)} / بار
                          </div>
                        </td>
                        <td className="py-3 px-2 text-xs text-neutral-600">
                          {fmtNum(t.counts.shipments)} بار · {fmtNum(t.counts.smsOutbox)} پیامک
                        </td>
                        <td className="py-3 px-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Button small variant="navy" onClick={() => openManage(t, 'wallet')}>
                              <Wallet className="w-3.5 h-3.5" /> شارژ کیف‌پول
                            </Button>
                            <Button small onClick={() => openManage(t, 'settings')}>
                              <Settings2 className="w-3.5 h-3.5" /> مدیریت
                            </Button>
                            <Button small onClick={() => openManage(t, 'apikeys')}>
                              <KeyRound className="w-3.5 h-3.5" /> کلید API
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

      {/* Full Company Operations Modal */}
      <Modal
        open={Boolean(selectedTenant)}
        onClose={() => setManageTenantId(null)}
        title={selectedTenant ? `مدیریت شرکت: ${selectedTenant.name}` : ''}
        wide
      >
        {selectedTenant && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5 rounded-xl bg-neutral-100 p-1 border border-neutral-200">
              {(
                [
                  { id: 'wallet', label: 'کیف‌پول و شارژ دلخواه', icon: Wallet },
                  { id: 'settings', label: 'ویرایش و تعرفه', icon: Settings2 },
                  { id: 'apikeys', label: 'کلیدهای API', icon: KeyRound },
                  { id: 'danger', label: 'تعلیق و حذف', icon: ShieldAlert },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setManageTab(tab.id)}
                  className={cx(
                    'flex-1 min-w-[110px] inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-extrabold transition-colors',
                    manageTab === tab.id
                      ? 'bg-[#102A43] text-white shadow-sm'
                      : 'text-neutral-600 hover:text-[#102A43] hover:bg-white/70'
                  )}
                >
                  <tab.icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              ))}
            </div>

            {manageTab === 'wallet' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-200">
                  <div>
                    <div className="text-xs text-neutral-500">موجودی فعلی کیف‌پول</div>
                    <div className="text-2xl font-black text-neutral-900 mt-0.5">
                      {formatTomanFromRials(selectedTenant.creditBalanceRials)}
                    </div>
                  </div>
                  <div className="text-xs text-neutral-500">
                    تعرفه هر بار: <strong className="text-neutral-900">{formatTomanFromRials(selectedTenant.pricePerShipmentRials)}</strong>
                  </div>
                </div>

                <form onSubmit={handleCustomTopup} className="space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {TOPUP_PRESETS.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setTopupAmount(String(amt))}
                        className={cx(
                          'px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors',
                          Number(topupAmount) === amt
                            ? 'bg-[#102A43] text-white border-[#102A43]'
                            : 'bg-white text-neutral-700 border-neutral-300 hover:border-[#102A43]'
                        )}
                      >
                        +{fmtNum(amt)} تومان
                      </button>
                    ))}
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <Field label="مبلغ شارژ دلخواه (تومان)">
                      <TextInput
                        type="number"
                        min={1000}
                        dir="ltr"
                        value={topupAmount}
                        onChange={(e) => setTopupAmount(e.target.value)}
                      />
                    </Field>
                    <Field label="شرح تراکنش (اختیاری)">
                      <TextInput
                        value={topupNote}
                        onChange={(e) => setTopupNote(e.target.value)}
                        placeholder="مثلاً: واریز کارت‌به‌کارت..."
                      />
                    </Field>
                  </div>
                  <div className="flex justify-end">
                    <Button type="submit" variant="navy" loading={busyId === 'topup'}>
                      <Wallet className="w-4 h-4" /> ثبت شارژ کیف‌پول
                    </Button>
                  </div>
                </form>

                {selectedTenant.recentLedger && selectedTenant.recentLedger.length > 0 && (
                  <div className="pt-2 border-t border-neutral-200">
                    <div className="text-xs font-extrabold text-neutral-900 mb-2">آخرین گردش‌های مالی</div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-right border-collapse">
                        <thead>
                          <tr className="border-b border-neutral-200 text-neutral-500">
                            <th className="py-1.5 px-2">نوع</th>
                            <th className="py-1.5 px-2">مبلغ</th>
                            <th className="py-1.5 px-2">مانده</th>
                            <th className="py-1.5 px-2">شرح</th>
                            <th className="py-1.5 px-2">زمان</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-100">
                          {selectedTenant.recentLedger.map((l) => (
                            <tr key={l.id}>
                              <td className="py-1.5 px-2 font-bold text-neutral-800">{LEDGER_LABELS[l.type] || l.type}</td>
                              <td className="py-1.5 px-2 font-bold text-neutral-900">{formatTomanFromRials(l.amountRials)}</td>
                              <td className="py-1.5 px-2 text-neutral-600">{formatTomanFromRials(l.balanceAfterRials)}</td>
                              <td className="py-1.5 px-2 text-neutral-500 max-w-[160px] truncate" title={l.note}>{l.note}</td>
                              <td className="py-1.5 px-2 text-neutral-500 whitespace-nowrap">{l.createdAtJalali}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {manageTab === 'settings' && (
              <form onSubmit={handleUpdateTenant} className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-3">
                  <Field label="نام باربری">
                    <TextInput required value={editName} onChange={(e) => setEditName(e.target.value)} />
                  </Field>
                  <Field label="تلفن پشتیبانی">
                    <TextInput dir="ltr" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} placeholder="021-..." />
                  </Field>
                </div>
                <div className="grid sm:grid-cols-2 gap-3 items-end">
                  <Field label="تعرفه هر محموله (تومان)">
                    <TextInput
                      type="number"
                      min={0}
                      dir="ltr"
                      value={editPriceToman}
                      onChange={(e) => setEditPriceToman(e.target.value)}
                    />
                  </Field>
                  <label className="flex items-center justify-between gap-3 rounded-xl border border-neutral-300 px-3.5 py-2.5 cursor-pointer">
                    <div>
                      <div className="text-xs font-extrabold text-neutral-900">ارسال پیامک خودکار</div>
                      <div className="text-[11px] text-neutral-500">ارسال پیامک برای مشتری و راننده</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={editSmsEnabled}
                      onChange={(e) => setEditSmsEnabled(e.target.checked)}
                      className="w-4 h-4 accent-emerald-600"
                    />
                  </label>
                </div>
                <div className="flex justify-end pt-2 border-t border-neutral-200">
                  <Button type="submit" variant="navy" loading={busyId === 'update_tenant'}>
                    ذخیره تغییرات
                  </Button>
                </div>
              </form>
            )}

            {manageTab === 'apikeys' && (
              <div className="space-y-4">
                <div className="space-y-3 pb-3 border-b border-neutral-200">
                  <Field label="عنوان کلید API جدید">
                    <TextInput value={keyLabel} onChange={(e) => setKeyLabel(e.target.value)} />
                  </Field>
                  <label className="flex items-center gap-2 text-xs text-neutral-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={revokeOldKeys}
                      onChange={(e) => setRevokeOldKeys(e.target.checked)}
                      className="w-4 h-4 accent-emerald-600"
                    />
                    ابطال خودکار کلیدهای فعال قبلی این شرکت
                  </label>
                  <div className="flex justify-end">
                    <Button variant="navy" loading={busyId === 'rotate_key'} onClick={handleRotateApiKey}>
                      <KeyRound className="w-4 h-4" /> صدور کلید API جدید
                    </Button>
                  </div>
                </div>

                <div>
                  <div className="text-xs font-extrabold text-neutral-900 mb-2">
                    کلیدهای فعال فعلی ({fmtNum(selectedTenant.activeApiKeys?.length ?? 0)})
                  </div>
                  {!selectedTenant.activeApiKeys || selectedTenant.activeApiKeys.length === 0 ? (
                    <p className="text-xs text-neutral-500">کلید فعالی ثبت نشده است.</p>
                  ) : (
                    <ul className="divide-y divide-neutral-100 border border-neutral-200 rounded-xl">
                      {selectedTenant.activeApiKeys.map((k) => (
                        <li key={k.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div>
                            <div className="font-bold text-neutral-900">{k.name}</div>
                            <code dir="ltr" className="text-[11px] font-mono text-neutral-600">{k.keyPrefix}••••••••</code>
                          </div>
                          <div className="text-neutral-500 text-[11px] text-end">
                            <div>ساخت: {k.createdAtJalali}</div>
                            <div>آخرین استفاده: {k.lastUsedAtJalali || 'هنوز استفاده نشده'}</div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            {manageTab === 'danger' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-neutral-200">
                  <div>
                    <div className="text-sm font-extrabold text-neutral-900">
                      وضعیت فعلی: {selectedTenant.status === 'ACTIVE' ? 'فعال' : 'تعلیق‌شده'}
                    </div>
                    <div className="text-xs text-neutral-500 mt-0.5">
                      در حالت تعلیق، ایجنت شرکت امکان ثبت محموله جدید نخواهد داشت ولی اطلاعات قبلی حفظ می‌شوند.
                    </div>
                  </div>
                  <Button
                    variant={selectedTenant.status === 'ACTIVE' ? 'danger' : 'emerald'}
                    loading={busyId === `toggle:${selectedTenant.id}`}
                    onClick={() => handleToggleStatus(selectedTenant)}
                  >
                    {selectedTenant.status === 'ACTIVE' ? 'تعلیق شرکت' : 'فعال‌سازی مجدد'}
                  </Button>
                </div>

                <div className="space-y-2.5">
                  <div className="text-sm font-extrabold text-red-700 flex items-center gap-1.5">
                    <Trash2 className="w-4 h-4" /> حذف دائمی شرکت باربری
                  </div>
                  <p className="text-xs text-neutral-600 leading-6">
                    تمام محموله‌ها، کلیدهای API و پیامک‌های این شرکت حذف می‌شوند. برای تأیید، شناسه{' '}
                    <code dir="ltr" className="font-mono font-bold text-neutral-900">{selectedTenant.slug}</code> را تایپ کنید:
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <TextInput
                      dir="ltr"
                      value={deleteSlugInput}
                      onChange={(e) => setDeleteSlugInput(e.target.value)}
                      placeholder={selectedTenant.slug}
                      className="font-mono flex-1"
                    />
                    <Button
                      variant="danger"
                      loading={busyId === 'delete_tenant'}
                      disabled={deleteSlugInput.trim().toLowerCase() !== selectedTenant.slug}
                      onClick={handleDeleteTenant}
                    >
                      <Trash2 className="w-4 h-4" /> حذف دائمی
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};

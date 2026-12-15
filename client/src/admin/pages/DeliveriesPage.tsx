import React from 'react';
import { Link } from 'react-router-dom';
import { Check, Minus } from 'lucide-react';
import { useAdminAuth } from '../AdminAuthContext';
import { AdminHistoryPanel, NotesPanel, StatusHistoryPanel, type AdminHistoryEntry, type NoteDto, type StatusHistoryEntry } from '../detailParts';
import { useAdminQuery } from '../hooks';
import { DELIVERY_METHOD_LABELS, DELIVERY_STATUS_LABELS, label } from '../labels';
import { ListPage, type DetailContext } from '../ListPage';
import { Badge, Card, CardTitle, DateTime, ErrorState, KV, Skeleton, shortId, statusTone, type Column } from '../ui';

interface DeliveryRow {
  id: string;
  claimId: string;
  itemId: string;
  itemTitle: string;
  method: string;
  status: string;
  safePointName: string | null;
  courierDestinationMasked: string | null;
  codes: { handoverIssued: boolean; handoverUsed: boolean; pickupIssued: boolean; pickupUsed: boolean };
  createdAt: string;
  updatedAt: string;
  deliveredAt: string | null;
  stalled: boolean;
}

interface DeliveryDetail extends DeliveryRow {
  operatorName: string | null;
  safePointReceiptNo: string | null;
  finalReceiptNo: string | null;
  handedOverAt: string | null;
  statusHistory: StatusHistoryEntry[];
  notes: NoteDto[];
  adminHistory: AdminHistoryEntry[];
}

const CodeState: React.FC<{ issued: boolean; used: boolean }> = ({ issued, used }) =>
  !issued ? (
    <span className="inline-flex items-center gap-1 text-neutral-400">
      <Minus className="w-3.5 h-3.5" /> صادر نشده
    </span>
  ) : used ? (
    <span className="inline-flex items-center gap-1 text-emerald-700">
      <Check className="w-3.5 h-3.5" /> استفاده شد
    </span>
  ) : (
    <span className="text-amber-700">صادر شده، استفاده نشده</span>
  );

const DeliveryDetailView: React.FC<DetailContext> = ({ id }) => {
  const { data, loading, error, reload } = useAdminQuery<DeliveryDetail>(`/deliveries/${id}`);
  const { can } = useAdminAuth();
  if (error && !data) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <Skeleton className="h-64" />;
  const d = data;
  return (
    <div className={loading ? 'opacity-60 space-y-4' : 'space-y-4'}>
      <Card>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg font-black">{d.itemTitle}</h3>
          <div className="flex gap-1.5">
            {d.stalled && <Badge tone="danger">معطل‌مانده</Badge>}
            <Badge tone={statusTone(d.status)}>{label(DELIVERY_STATUS_LABELS, d.status)}</Badge>
          </div>
        </div>
        <dl className="mt-3">
          <KV label="روش تحویل">{label(DELIVERY_METHOD_LABELS, d.method)}</KV>
          {d.safePointName && <KV label="نقطه امن">{d.safePointName}</KV>}
          {d.courierDestinationMasked && <KV label="مقصد پیک (ماسک‌شده)">{d.courierDestinationMasked}</KV>}
          {d.operatorName && <KV label="اپراتور نقطه امن">{d.operatorName}</KV>}
          <KV label="رسید نقطه امن">{d.safePointReceiptNo ?? '—'}</KV>
          <KV label="رسید دیجیتال نهایی">{d.finalReceiptNo ?? '—'}</KV>
          <KV label="کد تحویل به نقطه امن/پیک">
            <CodeState issued={d.codes.handoverIssued} used={d.codes.handoverUsed} />
          </KV>
          <KV label="کد دریافت نهایی">
            <CodeState issued={d.codes.pickupIssued} used={d.codes.pickupUsed} />
          </KV>
          <KV label="آغاز">
            <DateTime value={d.createdAt} />
          </KV>
          <KV label="آخرین تغییر">
            <DateTime value={d.updatedAt} />
          </KV>
          <KV label="تحویل نهایی">
            <DateTime value={d.deliveredAt} />
          </KV>
          <KV label="پرونده‌ها">
            <Link to={`/admin/claims?open=${d.claimId}`} className="hover:underline">
              پرونده‌ی مالکیت
            </Link>
            {' · '}
            <Link to={`/admin/items?open=${d.itemId}`} className="hover:underline">
              آگهی
            </Link>
          </KV>
        </dl>
        <p className="text-[11px] text-neutral-500 mt-3 leading-5">
          خود کدهای یک‌بارمصرف و هش آن‌ها هیچ‌جا نمایش داده نمی‌شود. مدیر نمی‌تواند تحویل را بدون تأیید طرفین «تکمیل» کند؛ فقط می‌تواند یادداشت یا مشکل ثبت کند.
        </p>
      </Card>
      <NotesPanel endpoint={`/deliveries/${d.id}/notes`} notes={d.notes} canAdd={can('deliveries.manage')} allowIssue onAdded={reload} />
      <StatusHistoryPanel entries={d.statusHistory} statusLabels={DELIVERY_STATUS_LABELS} />
      <AdminHistoryPanel entries={d.adminHistory} />
      <Card>
        <CardTitle>رسیدها</CardTitle>
        <p className="text-xs text-neutral-500">شماره‌ی رسیدها بالا نمایش داده شده است. تولید یا تغییر رسید از پنل ممکن نیست تا اعتبار حقوقی/امنیتی آن حفظ شود.</p>
      </Card>
    </div>
  );
};

const columns: Column<DeliveryRow>[] = [
  {
    key: 'item',
    header: 'آگهی',
    render: (d) => (
      <div>
        <div className="font-bold truncate max-w-[220px]">{d.itemTitle}</div>
        <div className="text-[11px] text-neutral-500 font-mono">{shortId(d.id)}</div>
      </div>
    ),
  },
  { key: 'method', header: 'روش', hideOnMobile: true, render: (d) => label(DELIVERY_METHOD_LABELS, d.method) },
  {
    key: 'status',
    header: 'وضعیت',
    sortKey: 'status',
    render: (d) => (
      <span className="inline-flex items-center gap-1.5">
        <Badge tone={statusTone(d.status)}>{label(DELIVERY_STATUS_LABELS, d.status)}</Badge>
        {d.stalled && <Badge tone="danger">معطل</Badge>}
      </span>
    ),
  },
  { key: 'where', header: 'مقصد', hideOnMobile: true, render: (d) => d.safePointName ?? d.courierDestinationMasked ?? '—' },
  { key: 'created', header: 'آغاز', sortKey: 'createdAt', hideOnMobile: true, render: (d) => <DateTime value={d.createdAt} /> },
  { key: 'updated', header: 'آخرین تغییر', sortKey: 'updatedAt', render: (d) => <DateTime value={d.updatedAt} /> },
];

export const DeliveriesPage: React.FC = () => (
  <ListPage<DeliveryRow>
    title="تحویل‌ها"
    subtitle="پیگیری وضعیت تحویل؛ کدهای یک‌بارمصرف نمایش داده نمی‌شوند."
    endpoint="/deliveries"
    columns={columns}
    rowKey={(d) => d.id}
    defaultSort={{ key: 'updatedAt', dir: 'desc' }}
    filters={[
      { key: 'q', label: 'جست‌وجوی عنوان آگهی یا شناسه', type: 'text' },
      { key: 'status', label: 'همه‌ی وضعیت‌ها', type: 'select', options: Object.entries(DELIVERY_STATUS_LABELS).map(([value, l]) => ({ value, label: l })) },
      { key: 'method', label: 'همه‌ی روش‌ها', type: 'select', options: Object.entries(DELIVERY_METHOD_LABELS).map(([value, l]) => ({ value, label: l })) },
      { key: 'stalled', label: 'معطل‌مانده‌ها', type: 'select', options: [{ value: '1', label: 'بدون پیشرفت بیش از ۷۲ ساعت' }] },
      { key: 'from', label: 'آغاز از', type: 'date' },
      { key: 'to', label: 'آغاز تا', type: 'date' },
    ]}
    detailTitle="جزئیات تحویل"
    renderDetail={(ctx) => <DeliveryDetailView {...ctx} />}
  />
);

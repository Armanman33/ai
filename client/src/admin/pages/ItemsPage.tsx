import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { adminPost } from '../adminApi';
import { useAdminAuth } from '../AdminAuthContext';
import { AdminHistoryPanel, NotesPanel, StatusHistoryPanel, useRunner, type AdminHistoryEntry, type NoteDto, type StatusHistoryEntry } from '../detailParts';
import { useAdminQuery } from '../hooks';
import { CATEGORY_LABELS, CLAIM_STATUS_LABELS, ITEM_STATUS_LABELS, REPORT_REASON_LABELS, REPORT_STAGE_LABELS, label } from '../labels';
import { ListPage, type DetailContext } from '../ListPage';
import { Badge, Button, Card, CardTitle, DateTime, ErrorState, Field, KV, ReasonDialog, Select, Skeleton, fmtNum, shortId, statusTone, type Column } from '../ui';

interface ItemRow {
  id: string;
  title: string;
  category: string;
  status: string;
  areaName: string;
  finderId: string;
  finderName: string;
  createdAt: string;
  expiresAt: string;
  reportsCount: number;
  claimsCount: number;
  isDemo: boolean;
}

interface ItemDetail {
  id: string;
  title: string;
  category: string;
  description: string;
  areaName: string;
  foundAt: string;
  deliveryMethod: string;
  safePointName: string | null;
  status: string;
  expiresAt: string;
  relistCount: number;
  isDemo: boolean;
  createdAt: string;
  finder: { id: string; name: string; isSuspended: boolean };
  imageUrl: string | null;
  questionCount: number;
  reports: { id: string; reason: string; details: string; stage?: string; status: string; resolution: string | null; createdAt: string; reporterName: string }[];
  claims: { id: string; status: string; attemptNumber: number; createdAt: string }[];
  possibleDuplicates: { id: string; title: string; status: string; createdAt: string }[];
  statusHistory: StatusHistoryEntry[];
  notes: NoteDto[];
  adminHistory: AdminHistoryEntry[];
}

const ItemDetailView: React.FC<DetailContext> = ({ id, reload }) => {
  const { data, loading, error, reload: reloadDetail } = useAdminQuery<ItemDetail>(`/items/${id}`);
  const { can } = useAdminAuth();
  const run = useRunner(() => {
    reloadDetail();
    reload();
  });
  const [dialog, setDialog] = useState<'remove' | 'restore' | 'extend' | null>(null);
  const [days, setDays] = useState('1');

  if (error && !data) return <ErrorState message={error.message} onRetry={reloadDetail} />;
  if (!data) return <Skeleton className="h-64" />;
  const it = data;
  const canModerate = can('items.moderate');

  return (
    <div className={loading ? 'opacity-60 space-y-4' : 'space-y-4'}>
      <Card>
        {it.imageUrl ? (
          <img src={it.imageUrl} alt={`تصویر آگهی ${it.title}`} className="w-full max-h-72 object-contain rounded-xl bg-neutral-100 mb-3" />
        ) : (
          <div className="w-full h-24 rounded-xl bg-neutral-100 text-neutral-400 text-xs grid place-items-center mb-3">تصویر برای آگهی حذف‌شده نمایش داده نمی‌شود</div>
        )}
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-lg font-black">{it.title}</h3>
          <div className="flex gap-1.5 shrink-0">
            {it.isDemo && <Badge tone="info">نمایشی</Badge>}
            <Badge tone={statusTone(it.status)}>{label(ITEM_STATUS_LABELS, it.status)}</Badge>
          </div>
        </div>
        {it.description && <p className="text-sm text-neutral-700 mt-2 whitespace-pre-wrap break-words">{it.description}</p>}
        <dl className="mt-3">
          <KV label="دسته‌بندی">{label(CATEGORY_LABELS, it.category)}</KV>
          <KV label="منطقه">{it.areaName}</KV>
          <KV label="زمان پیدا شدن">
            <DateTime value={it.foundAt} />
          </KV>
          <KV label="ثبت آگهی">
            <DateTime value={it.createdAt} />
          </KV>
          <KV label="انقضا">
            <DateTime value={it.expiresAt} />
          </KV>
          <KV label="روش تحویل">{it.deliveryMethod === 'courier' ? 'پیک' : `نقطه امن${it.safePointName ? ` — ${it.safePointName}` : ''}`}</KV>
          <KV label="تعداد پرسش‌های محرمانه">{fmtNum(it.questionCount)}</KV>
          <KV label="دفعات ثبت مجدد">{fmtNum(it.relistCount)}</KV>
          <KV label="ثبت‌کننده">
            <Link to={`/admin/users?open=${it.finder.id}`} className="underline-offset-2 hover:underline">
              {it.finder.name}
            </Link>{' '}
            {it.finder.isSuspended && <Badge tone="danger">مسدود</Badge>}
          </KV>
        </dl>
        {canModerate && (
          <div className="flex flex-wrap gap-2 mt-3">
            {(it.status === 'active' || it.status === 'expired') && (
              <Button small variant="danger" onClick={() => setDialog('remove')}>
                حذف آگهی
              </Button>
            )}
            {it.status === 'removed' && (
              <Button small variant="dark" onClick={() => setDialog('restore')}>
                بازیابی آگهی
              </Button>
            )}
            {(it.status === 'active' || it.status === 'expired') && (
              <Button small variant="outline" onClick={() => setDialog('extend')}>
                تمدید
              </Button>
            )}
            {(it.status === 'claimed' || it.status === 'delivered') && <span className="text-xs text-neutral-500">این آگهی پرونده‌ی فعال/تکمیل‌شده دارد و حذف‌شدنی نیست.</span>}
          </div>
        )}
      </Card>

      {it.possibleDuplicates.length > 0 && (
        <Card className="border-amber-200">
          <CardTitle>احتمال آگهی تکراری</CardTitle>
          <ul className="space-y-1.5 text-sm">
            {it.possibleDuplicates.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-2">
                <Link to={`/admin/items?open=${d.id}`} className="font-bold hover:underline truncate">
                  {d.title}
                </Link>
                <Badge tone={statusTone(d.status)}>{label(ITEM_STATUS_LABELS, d.status)}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <CardTitle>گزارش‌های این آگهی</CardTitle>
        {it.reports.length === 0 ? (
          <p className="text-xs text-neutral-500">گزارشی ثبت نشده است.</p>
        ) : (
          <ul className="space-y-2">
            {it.reports.map((r) => (
              <li key={r.id} className="text-sm">
                <div className="flex items-center justify-between gap-2">
                  <Link to={`/admin/reports?open=${r.id}`} className="font-bold hover:underline">
                    {label(REPORT_REASON_LABELS, r.reason)}
                  </Link>
                  <Badge tone="neutral">{label(REPORT_STAGE_LABELS, r.status)}</Badge>
                </div>
                <div className="text-xs text-neutral-500">
                  توسط {r.reporterName} · <DateTime value={r.createdAt} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {it.claims.length > 0 && (
        <Card>
          <CardTitle>درخواست‌های مالکیت</CardTitle>
          <ul className="space-y-1.5 text-sm">
            {it.claims.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2">
                <Link to={`/admin/claims?open=${c.id}`} className="font-mono text-xs hover:underline">
                  {shortId(c.id)}
                </Link>
                <span className="flex items-center gap-2">
                  <span className="text-xs text-neutral-500">تلاش {fmtNum(c.attemptNumber)}</span>
                  <Badge tone={statusTone(c.status)}>{label(CLAIM_STATUS_LABELS, c.status)}</Badge>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <NotesPanel endpoint={`/items/${it.id}/notes`} notes={it.notes} canAdd={canModerate} onAdded={reloadDetail} />
      <StatusHistoryPanel entries={it.statusHistory} statusLabels={ITEM_STATUS_LABELS} />
      <AdminHistoryPanel entries={it.adminHistory} />

      <ReasonDialog
        open={dialog === 'remove'}
        title="حذف آگهی"
        danger
        confirmLabel="حذف آگهی"
        description="آگهی از سایت پنهان می‌شود (حذف نرم) و ثبت‌کننده با یک اعلان مطلع می‌شود. می‌توانید بعداً آن را بازیابی کنید."
        onClose={() => setDialog(null)}
        onSubmit={async (reason) => {
          if (await run(() => adminPost(`/items/${it.id}/remove`, { reason }), 'آگهی حذف شد.')) setDialog(null);
        }}
      />
      <ReasonDialog
        open={dialog === 'restore'}
        title="بازیابی آگهی"
        confirmLabel="بازیابی"
        onClose={() => setDialog(null)}
        onSubmit={async (reason) => {
          if (await run(() => adminPost(`/items/${it.id}/restore`, { reason }), 'آگهی بازیابی شد.')) setDialog(null);
        }}
      />
      <ReasonDialog
        open={dialog === 'extend'}
        title="تمدید آگهی"
        confirmLabel="تمدید"
        extra={
          <Field label="مدت تمدید">
            <Select value={days} onChange={(e) => setDays(e.target.value)} options={['1', '2', '3', '5', '7'].map((d) => ({ value: d, label: `${fmtNum(Number(d))} روز` }))} />
          </Field>
        }
        onClose={() => setDialog(null)}
        onSubmit={async (reason) => {
          if (await run(() => adminPost(`/items/${it.id}/extend`, { days: Number(days), reason }), 'آگهی تمدید شد.')) setDialog(null);
        }}
      />
    </div>
  );
};

const columns: Column<ItemRow>[] = [
  {
    key: 'title',
    header: 'آگهی',
    sortKey: 'title',
    render: (i) => (
      <div className="min-w-0">
        <div className="font-bold truncate max-w-[220px]">
          {i.title} {i.isDemo && <Badge tone="info">نمایشی</Badge>}
        </div>
        <div className="text-[11px] text-neutral-500 font-mono">{shortId(i.id)}</div>
      </div>
    ),
  },
  { key: 'category', header: 'دسته', hideOnMobile: true, render: (i) => label(CATEGORY_LABELS, i.category) },
  { key: 'status', header: 'وضعیت', sortKey: 'status', render: (i) => <Badge tone={statusTone(i.status)}>{label(ITEM_STATUS_LABELS, i.status)}</Badge> },
  { key: 'area', header: 'منطقه', hideOnMobile: true, render: (i) => i.areaName },
  { key: 'finder', header: 'ثبت‌کننده', hideOnMobile: true, render: (i) => i.finderName },
  { key: 'reports', header: 'گزارش', sortKey: 'reports', render: (i) => (i.reportsCount > 0 ? <Badge tone="danger">{fmtNum(i.reportsCount)}</Badge> : '۰') },
  { key: 'created', header: 'ثبت', sortKey: 'createdAt', hideOnMobile: true, render: (i) => <DateTime value={i.createdAt} /> },
  { key: 'expires', header: 'انقضا', sortKey: 'expiresAt', hideOnMobile: true, render: (i) => <DateTime value={i.expiresAt} /> },
];

export const ItemsPage: React.FC = () => {
  const { can } = useAdminAuth();
  const run = useRunner(() => undefined);
  const [bulk, setBulk] = useState<{ action: 'remove' | 'extend'; ids: string[]; done: () => void } | null>(null);
  const [days, setDays] = useState('1');
  return (
    <>
      <ListPage<ItemRow>
        title="آگهی‌های پیدا‌شده"
        subtitle="بررسی، تعدیل و حذف نرم آگهی‌ها"
        endpoint="/items"
        columns={columns}
        rowKey={(i) => i.id}
        exportKind="items"
        defaultSort={{ key: 'createdAt', dir: 'desc' }}
        filters={[
          { key: 'q', label: 'جست‌وجوی عنوان یا شناسه', type: 'text' },
          { key: 'status', label: 'همه‌ی وضعیت‌ها', type: 'select', options: Object.entries(ITEM_STATUS_LABELS).map(([value, l]) => ({ value, label: l })) },
          { key: 'category', label: 'همه‌ی دسته‌ها', type: 'select', options: Object.entries(CATEGORY_LABELS).map(([value, l]) => ({ value, label: l })) },
          { key: 'area', label: 'منطقه', type: 'text' },
          { key: 'reported', label: 'گزارش‌شده‌ها', type: 'select', options: [{ value: '1', label: 'فقط دارای گزارش' }] },
          { key: 'from', label: 'ثبت از', type: 'date' },
          { key: 'to', label: 'ثبت تا', type: 'date' },
        ]}
        detailTitle="جزئیات آگهی"
        renderDetail={(ctx) => <ItemDetailView {...ctx} />}
        bulkBar={
          can('items.moderate')
            ? (ids, done) => (
                <>
                  <Button small variant="danger" onClick={() => setBulk({ action: 'remove', ids, done })}>
                    حذف گروهی
                  </Button>
                  <Button small variant="outline" onClick={() => setBulk({ action: 'extend', ids, done })}>
                    تمدید گروهی
                  </Button>
                </>
              )
            : undefined
        }
      />
      <ReasonDialog
        open={bulk !== null}
        title={bulk?.action === 'remove' ? `حذف گروهی ${fmtNum(bulk.ids.length)} آگهی` : `تمدید گروهی ${fmtNum(bulk?.ids.length ?? 0)} آگهی`}
        danger={bulk?.action === 'remove'}
        confirmLabel={bulk?.action === 'remove' ? 'حذف همه' : 'تمدید همه'}
        description="عملیات گروهی اتمیک است: اگر حتی یک آگهی مجاز نباشد، هیچ‌کدام تغییر نمی‌کنند. انجام آن تأیید مجدد رمز می‌خواهد."
        extra={
          bulk?.action === 'extend' ? (
            <Field label="مدت تمدید">
              <Select value={days} onChange={(e) => setDays(e.target.value)} options={['1', '2', '3', '5', '7'].map((d) => ({ value: d, label: `${fmtNum(Number(d))} روز` }))} />
            </Field>
          ) : undefined
        }
        onClose={() => setBulk(null)}
        onSubmit={async (reason) => {
          if (!bulk) return;
          const ok = await run(
            () => adminPost('/items/bulk', { action: bulk.action, ids: bulk.ids, reason, days: bulk.action === 'extend' ? Number(days) : undefined }),
            'عملیات گروهی انجام شد.'
          );
          if (ok) {
            bulk.done();
            setBulk(null);
          }
        }}
      />
    </>
  );
};

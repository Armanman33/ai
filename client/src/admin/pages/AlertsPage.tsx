import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { adminPost } from '../adminApi';
import { useAdminAuth } from '../AdminAuthContext';
import { AdminHistoryPanel, NotesPanel, StatusHistoryPanel, useRunner, type AdminHistoryEntry, type NoteDto, type StatusHistoryEntry } from '../detailParts';
import { useAdminQuery } from '../hooks';
import { ALERT_STATUS_LABELS, CATEGORY_LABELS, label } from '../labels';
import { ListPage, type DetailContext } from '../ListPage';
import { Badge, Button, Card, DateTime, ErrorState, Field, KV, ReasonDialog, Select, Skeleton, fmtNum, shortId, statusTone, type Column } from '../ui';

interface AlertRow {
  id: string;
  userId: string;
  userName: string;
  title: string;
  category: string;
  areaName: string;
  radiusMeters: number;
  status: string;
  expiresAt: string;
  createdAt: string;
  matchesCount: number;
  isDemo: boolean;
}

interface AlertDetail extends AlertRow {
  lostDate: string;
  relistCount: number;
  notificationsSent: number;
  notificationsRead: number;
  statusHistory: StatusHistoryEntry[];
  notes: NoteDto[];
  adminHistory: AdminHistoryEntry[];
}

const AlertDetailView: React.FC<DetailContext> = ({ id, reload }) => {
  const { data, loading, error, reload: reloadDetail } = useAdminQuery<AlertDetail>(`/alerts/${id}`);
  const { can } = useAdminAuth();
  const run = useRunner(() => {
    reloadDetail();
    reload();
  });
  const [dialog, setDialog] = useState<'cancel' | 'extend' | null>(null);
  const [days, setDays] = useState('1');
  if (error && !data) return <ErrorState message={error.message} onRetry={reloadDetail} />;
  if (!data) return <Skeleton className="h-64" />;
  const a = data;
  const manage = can('alerts.manage');
  return (
    <div className={loading ? 'opacity-60 space-y-4' : 'space-y-4'}>
      <Card>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg font-black">{a.title}</h3>
          <Badge tone={statusTone(a.status)}>{label(ALERT_STATUS_LABELS, a.status)}</Badge>
        </div>
        <dl className="mt-3">
          <KV label="کاربر">
            <Link to={`/admin/users?open=${a.userId}`} className="hover:underline">
              {a.userName}
            </Link>
          </KV>
          <KV label="دسته‌بندی">{label(CATEGORY_LABELS, a.category)}</KV>
          <KV label="منطقه">{a.areaName}</KV>
          <KV label="شعاع جست‌وجو">{fmtNum(a.radiusMeters)} متر</KV>
          <KV label="تاریخ گم شدن">
            <DateTime value={a.lostDate} />
          </KV>
          <KV label="ثبت">
            <DateTime value={a.createdAt} />
          </KV>
          <KV label="انقضا">
            <DateTime value={a.expiresAt} />
          </KV>
          <KV label="تعداد تطبیق‌ها">{fmtNum(a.matchesCount)}</KV>
          <KV label="اعلان‌های تطبیق">
            {fmtNum(a.notificationsSent)} ارسال · {fmtNum(a.notificationsRead)} خوانده‌شده
          </KV>
          <KV label="وضعیت پرداخت">
            <Badge tone="neutral">درگاه پرداخت در سامانه وجود ندارد</Badge>
          </KV>
        </dl>
        {manage && (
          <div className="flex flex-wrap gap-2 mt-3">
            {a.status === 'active' && (
              <Button small variant="danger" onClick={() => setDialog('cancel')}>
                لغو هشدار
              </Button>
            )}
            {a.status !== 'resolved' && (
              <Button small variant="outline" onClick={() => setDialog('extend')}>
                تمدید
              </Button>
            )}
          </div>
        )}
      </Card>
      <NotesPanel endpoint={`/alerts/${a.id}/notes`} notes={a.notes} canAdd={manage} onAdded={reloadDetail} />
      <StatusHistoryPanel entries={a.statusHistory} statusLabels={ALERT_STATUS_LABELS} />
      <AdminHistoryPanel entries={a.adminHistory} />
      <ReasonDialog
        open={dialog === 'cancel'}
        title="لغو هشدار"
        danger
        confirmLabel="لغو هشدار"
        description="هشدار منقضی می‌شود و کاربر دیگر اعلان تطبیق نمی‌گیرد."
        onClose={() => setDialog(null)}
        onSubmit={async (reason) => {
          if (await run(() => adminPost(`/alerts/${a.id}/cancel`, { reason }), 'هشدار لغو شد.')) setDialog(null);
        }}
      />
      <ReasonDialog
        open={dialog === 'extend'}
        title="تمدید هشدار"
        confirmLabel="تمدید"
        extra={
          <Field label="مدت تمدید">
            <Select value={days} onChange={(e) => setDays(e.target.value)} options={['1', '2', '3', '5'].map((d) => ({ value: d, label: `${fmtNum(Number(d))} روز` }))} />
          </Field>
        }
        onClose={() => setDialog(null)}
        onSubmit={async (reason) => {
          if (await run(() => adminPost(`/alerts/${a.id}/extend`, { days: Number(days), reason }), 'هشدار تمدید شد.')) setDialog(null);
        }}
      />
    </div>
  );
};

const columns: Column<AlertRow>[] = [
  {
    key: 'title',
    header: 'هشدار',
    sortKey: 'status',
    render: (a) => (
      <div>
        <div className="font-bold truncate max-w-[220px]">
          {a.title} {a.isDemo && <Badge tone="info">نمایشی</Badge>}
        </div>
        <div className="text-[11px] text-neutral-500 font-mono">{shortId(a.id)}</div>
      </div>
    ),
  },
  { key: 'category', header: 'دسته', hideOnMobile: true, render: (a) => label(CATEGORY_LABELS, a.category) },
  { key: 'status', header: 'وضعیت', render: (a) => <Badge tone={statusTone(a.status)}>{label(ALERT_STATUS_LABELS, a.status)}</Badge> },
  { key: 'area', header: 'منطقه', hideOnMobile: true, render: (a) => a.areaName },
  { key: 'user', header: 'کاربر', hideOnMobile: true, render: (a) => a.userName },
  { key: 'matches', header: 'تطبیق', sortKey: 'matches', render: (a) => fmtNum(a.matchesCount) },
  { key: 'created', header: 'ثبت', sortKey: 'createdAt', render: (a) => <DateTime value={a.createdAt} /> },
  { key: 'expires', header: 'انقضا', sortKey: 'expiresAt', hideOnMobile: true, render: (a) => <DateTime value={a.expiresAt} /> },
];

export const AlertsPage: React.FC = () => (
  <ListPage<AlertRow>
    title="هشدارهای گمشده"
    subtitle="هشدار کاربرانی که چیزی گم کرده‌اند و منتظر تطبیق با آگهی‌های پیدا‌شده‌اند."
    endpoint="/alerts"
    columns={columns}
    rowKey={(a) => a.id}
    exportKind="alerts"
    defaultSort={{ key: 'createdAt', dir: 'desc' }}
    filters={[
      { key: 'q', label: 'جست‌وجوی عنوان یا شناسه', type: 'text' },
      { key: 'status', label: 'همه‌ی وضعیت‌ها', type: 'select', options: Object.entries(ALERT_STATUS_LABELS).map(([value, l]) => ({ value, label: l })) },
      { key: 'category', label: 'همه‌ی دسته‌ها', type: 'select', options: Object.entries(CATEGORY_LABELS).map(([value, l]) => ({ value, label: l })) },
      { key: 'from', label: 'ثبت از', type: 'date' },
      { key: 'to', label: 'ثبت تا', type: 'date' },
    ]}
    detailTitle="جزئیات هشدار"
    renderDetail={(ctx) => <AlertDetailView {...ctx} />}
  />
);

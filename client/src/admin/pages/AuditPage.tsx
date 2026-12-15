import React, { useState } from 'react';
import { ACTION_LABELS, ENTITY_LABELS, label } from '../labels';
import { ListPage } from '../ListPage';
import { Badge, Card, DataTable, DateTime, type Column } from '../ui';
import { useAdminQuery } from '../hooks';
import type { Paged } from '../adminApi';

interface AuditRow {
  id: string;
  adminUsername: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  result: string;
  details: Record<string, unknown>;
  ip: string | null;
  createdAt: string;
}

interface SystemEvent {
  id: string;
  entityType: string;
  entityId: string;
  actorRole: string;
  fromStatus: string | null;
  toStatus: string;
  note: string;
  createdAt: string;
}

const detailText = (d: Record<string, unknown>): string => {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(d)) {
    if (v === null || v === undefined || v === '') continue;
    parts.push(`${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`);
  }
  return parts.join(' · ');
};

const columns: Column<AuditRow>[] = [
  { key: 'time', header: 'زمان', sortKey: 'createdAt', render: (r) => <DateTime value={r.createdAt} /> },
  { key: 'admin', header: 'مدیر', render: (r) => <span className="font-bold">{r.adminUsername ?? '—'}</span> },
  { key: 'action', header: 'عملیات', sortKey: 'action', render: (r) => label(ACTION_LABELS, r.action) },
  {
    key: 'entity',
    header: 'مورد',
    hideOnMobile: true,
    render: (r) => (r.entityType ? <span className="text-xs">{`${label(ENTITY_LABELS, r.entityType)} ${r.entityId ? r.entityId.slice(0, 8) : ''}`}</span> : '—'),
  },
  {
    key: 'result',
    header: 'نتیجه',
    render: (r) => <Badge tone={r.result === 'success' ? 'success' : r.result === 'denied' ? 'warn' : 'danger'}>{r.result === 'success' ? 'موفق' : r.result === 'denied' ? 'ردشده' : 'ناموفق'}</Badge>,
  },
  { key: 'details', header: 'جزئیات', hideOnMobile: true, render: (r) => <span className="text-[11px] text-neutral-500 break-words line-clamp-2 max-w-[320px] inline-block">{detailText(r.details)}</span> },
  { key: 'ip', header: 'IP', hideOnMobile: true, render: (r) => <span className="font-mono text-[11px]" dir="ltr">{r.ip ?? '—'}</span> },
];

const eventColumns: Column<SystemEvent>[] = [
  { key: 'time', header: 'زمان', render: (r) => <DateTime value={r.createdAt} /> },
  { key: 'entity', header: 'مورد', render: (r) => `${label(ENTITY_LABELS, r.entityType)} ${r.entityId.slice(0, 8)}` },
  { key: 'actor', header: 'عامل', render: (r) => r.actorRole },
  { key: 'status', header: 'تغییر وضعیت', render: (r) => `${r.fromStatus ?? '—'} ← ${r.toStatus}` },
  { key: 'note', header: 'توضیح', hideOnMobile: true, render: (r) => <span className="text-xs text-neutral-600">{r.note}</span> },
];

const SystemEvents: React.FC = () => {
  const [page, setPage] = useState(1);
  const [entityType, setEntityType] = useState('');
  const q = useAdminQuery<Paged<SystemEvent>>('/audit/system-events', { page, entityType });
  return (
    <Card padded={false} className="mt-6">
      <div className="p-4 border-b border-neutral-200 flex items-center justify-between gap-3">
        <h2 className="text-sm font-extrabold">رویدادهای وضعیت سامانه (آگهی، هشدار، ادعا، تحویل)</h2>
        <select
          aria-label="نوع موجودیت"
          className="rounded-xl border border-neutral-300 px-3 py-2 text-sm bg-white"
          value={entityType}
          onChange={(e) => {
            setEntityType(e.target.value);
            setPage(1);
          }}
        >
          <option value="">همه</option>
          <option value="item">آگهی</option>
          <option value="alert">هشدار</option>
          <option value="claim">پرونده مالکیت</option>
          <option value="delivery">تحویل</option>
        </select>
      </div>
      <DataTable<SystemEvent> columns={eventColumns} data={q.data} loading={q.loading} error={q.error?.message ?? null} onRetry={q.reload} rowKey={(r) => r.id} onPage={setPage} />
    </Card>
  );
};

export const AuditPage: React.FC = () => (
  <div>
    <ListPage<AuditRow>
      title="گزارش فعالیت‌ها"
      subtitle="همه‌ی اقدام‌های مدیران و اپراتورها. این فهرست فقط‌افزودنی است و هیچ‌کس نمی‌تواند رکوردی را ویرایش یا حذف کند."
      endpoint="/audit"
      columns={columns}
      rowKey={(r) => r.id}
      exportKind="audit"
      exportPermission="export.run"
      defaultSort={{ key: 'createdAt', dir: 'desc' }}
      filters={[
        { key: 'action', label: 'نوع عملیات (مثلاً user.)', type: 'text' },
        { key: 'admin', label: 'نام کاربری مدیر', type: 'text' },
        {
          key: 'entityType',
          label: 'همه‌ی موجودیت‌ها',
          type: 'select',
          options: Object.entries(ENTITY_LABELS).map(([value, l]) => ({ value, label: l })),
        },
        {
          key: 'result',
          label: 'همه‌ی نتیجه‌ها',
          type: 'select',
          options: [
            { value: 'success', label: 'موفق' },
            { value: 'denied', label: 'ردشده (عدم دسترسی)' },
            { value: 'failed', label: 'ناموفق' },
          ],
        },
        { key: 'from', label: 'از تاریخ', type: 'date' },
        { key: 'to', label: 'تا تاریخ', type: 'date' },
      ]}
    />
    <SystemEvents />
  </div>
);


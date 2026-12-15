import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { adminPost } from '../adminApi';
import { useAdminAuth } from '../AdminAuthContext';
import { AdminHistoryPanel, NotesPanel, useRunner, type AdminHistoryEntry, type NoteDto } from '../detailParts';
import { useAdminQuery } from '../hooks';
import { ITEM_STATUS_LABELS, REPORT_REASON_LABELS, REPORT_STAGE_LABELS, label } from '../labels';
import { ListPage, type DetailContext } from '../ListPage';
import { Badge, Button, Card, CardTitle, DateTime, ErrorState, Field, KV, Modal, Select, Skeleton, Textarea, fmtNum, shortId, statusTone, type Column } from '../ui';

interface ReportRow {
  id: string;
  reason: string;
  stage: string;
  createdAt: string;
  itemId: string | null;
  itemTitle: string | null;
  itemStatus: string | null;
  reporterId: string;
  reporterName: string;
  reportedUserId: string | null;
  reportedUserName: string | null;
  assignedTo: string | null;
  sameItemReports: number;
}

interface SimilarReport {
  id: string;
  reason: string;
  stage: string;
  createdAt: string;
  reporterName?: string;
}

interface ReportDetail extends ReportRow {
  details: string;
  assignedAdminId: string | null;
  reviewedAt: string | null;
  similarOnItem: SimilarReport[];
  otherAgainstUser: SimilarReport[];
  notes: NoteDto[];
  history: AdminHistoryEntry[];
}

const stageTone = (s: string) => (s === 'new' ? 'warn' : s === 'upheld' ? 'danger' : s === 'in_review' || s === 'needs_info' ? 'info' : 'neutral') as 'warn' | 'danger' | 'info' | 'neutral';

const ReportDetailView: React.FC<DetailContext> = ({ id, reload }) => {
  const { data, loading, error, reload: reloadDetail } = useAdminQuery<ReportDetail>(`/reports/${id}`);
  const assignees = useAdminQuery<{ admins: { id: string; username: string; displayName: string }[] }>('/reports/assignees');
  const { can } = useAdminAuth();
  const run = useRunner(() => {
    reloadDetail();
    reload();
  });
  const [resolveOpen, setResolveOpen] = useState(false);
  const [resolution, setResolution] = useState('dismissed');
  const [note, setNote] = useState('');
  const [removeItem, setRemoveItem] = useState(false);
  const [suspendUser, setSuspendUser] = useState(false);
  const [busy, setBusy] = useState(false);

  if (error && !data) return <ErrorState message={error.message} onRetry={reloadDetail} />;
  if (!data) return <Skeleton className="h-64" />;
  const r = data;
  const manage = can('reports.manage');
  const final = ['upheld', 'dismissed', 'closed'].includes(r.stage);

  const submitResolve = async () => {
    setBusy(true);
    const ok = await run(
      () =>
        adminPost(`/reports/${r.id}/action`, {
          action: 'resolve',
          resolution,
          note: note.trim(),
          removeItem: resolution === 'upheld' && removeItem ? true : undefined,
          suspendUser: resolution === 'upheld' && suspendUser ? true : undefined,
        }),
      'گزارش نهایی شد.'
    );
    setBusy(false);
    if (ok) setResolveOpen(false);
  };

  return (
    <div className={loading ? 'opacity-60 space-y-4' : 'space-y-4'}>
      <Card>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg font-black">{label(REPORT_REASON_LABELS, r.reason)}</h3>
          <Badge tone={stageTone(r.stage)}>{label(REPORT_STAGE_LABELS, r.stage)}</Badge>
        </div>
        {r.details && <p className="text-sm text-neutral-700 mt-2 whitespace-pre-wrap break-words">{r.details}</p>}
        <dl className="mt-3">
          <KV label="گزارش‌دهنده">
            <Link to={`/admin/users?open=${r.reporterId}`} className="hover:underline">
              {r.reporterName}
            </Link>
          </KV>
          <KV label="آگهی مرتبط">
            {r.itemId ? (
              <span className="inline-flex items-center gap-1.5">
                <Link to={`/admin/items?open=${r.itemId}`} className="hover:underline">
                  {r.itemTitle}
                </Link>
                {r.itemStatus && <Badge tone={statusTone(r.itemStatus)}>{label(ITEM_STATUS_LABELS, r.itemStatus)}</Badge>}
              </span>
            ) : (
              '—'
            )}
          </KV>
          <KV label="کاربر مورد گزارش">
            {r.reportedUserId ? (
              <Link to={`/admin/users?open=${r.reportedUserId}`} className="hover:underline">
                {r.reportedUserName}
              </Link>
            ) : (
              '—'
            )}
          </KV>
          <KV label="مسئول بررسی">{r.assignedTo ?? 'بدون مسئول'}</KV>
          <KV label="تاریخ ثبت">
            <DateTime value={r.createdAt} />
          </KV>
          <KV label="گزارش‌های همین آگهی">{fmtNum(r.sameItemReports)}</KV>
        </dl>

        {manage && !final && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap gap-2">
              {r.stage === 'new' && (
                <Button small variant="dark" onClick={() => void run(() => adminPost(`/reports/${r.id}/action`, { action: 'start_review' }), 'بررسی شروع شد.')}>
                  شروع بررسی
                </Button>
              )}
              {r.stage !== 'needs_info' && (
                <Button small variant="outline" onClick={() => void run(() => adminPost(`/reports/${r.id}/action`, { action: 'needs_info' }), 'به «نیازمند اطلاعات بیشتر» تغییر کرد.')}>
                  نیازمند اطلاعات بیشتر
                </Button>
              )}
              <Button small variant="primary" onClick={() => setResolveOpen(true)}>
                نتیجه‌گیری و بستن گزارش
              </Button>
            </div>
            <Field label="ارجاع به مدیر">
              <Select
                placeholder="انتخاب مسئول…"
                value={r.assignedAdminId ?? ''}
                options={(assignees.data?.admins ?? []).map((a) => ({ value: a.id, label: `${a.displayName} (${a.username})` }))}
                onChange={(e) => e.target.value && void run(() => adminPost(`/reports/${r.id}/action`, { action: 'assign', adminId: e.target.value }), 'گزارش ارجاع داده شد.')}
              />
            </Field>
          </div>
        )}
      </Card>

      {(r.similarOnItem.length > 0 || r.otherAgainstUser.length > 0) && (
        <Card>
          <CardTitle>گزارش‌های مرتبط</CardTitle>
          {r.similarOnItem.length > 0 && (
            <>
              <div className="text-xs font-bold text-neutral-500 mb-1">روی همین آگهی</div>
              <ul className="space-y-1.5 mb-3">
                {r.similarOnItem.map((s) => (
                  <li key={s.id} className="flex items-center justify-between text-sm">
                    <Link to={`/admin/reports?open=${s.id}`} className="hover:underline">
                      {label(REPORT_REASON_LABELS, s.reason)} — {s.reporterName}
                    </Link>
                    <Badge tone={stageTone(s.stage)}>{label(REPORT_STAGE_LABELS, s.stage)}</Badge>
                  </li>
                ))}
              </ul>
            </>
          )}
          {r.otherAgainstUser.length > 0 && (
            <>
              <div className="text-xs font-bold text-neutral-500 mb-1">علیه همین کاربر</div>
              <ul className="space-y-1.5">
                {r.otherAgainstUser.map((s) => (
                  <li key={s.id} className="flex items-center justify-between text-sm">
                    <Link to={`/admin/reports?open=${s.id}`} className="font-mono text-xs hover:underline">
                      {shortId(s.id)}
                    </Link>
                    <Badge tone={stageTone(s.stage)}>{label(REPORT_STAGE_LABELS, s.stage)}</Badge>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      )}

      <NotesPanel endpoint={`/reports/${r.id}/notes`} notes={r.notes} canAdd={manage} onAdded={reloadDetail} />
      <AdminHistoryPanel entries={r.history} />

      <Modal
        open={resolveOpen}
        onClose={() => (busy ? undefined : setResolveOpen(false))}
        title="نتیجه‌گیری گزارش"
        wide
        footer={
          <>
            <Button onClick={() => setResolveOpen(false)} disabled={busy}>
              انصراف
            </Button>
            <Button variant="dark" loading={busy} disabled={note.trim().length < 5} onClick={submitResolve}>
              ثبت نتیجه
            </Button>
          </>
        }
      >
        <Field label="نتیجه">
          <Select
            value={resolution}
            onChange={(e) => setResolution(e.target.value)}
            options={[
              { value: 'upheld', label: 'تأیید تخلف' },
              { value: 'dismissed', label: 'رد گزارش (تخلفی نبود)' },
              { value: 'closed', label: 'مختومه (بدون نتیجه‌ی مشخص)' },
            ]}
          />
        </Field>
        {resolution === 'upheld' && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-3 space-y-2 text-sm">
            <div className="font-bold text-red-800">اقدام‌های همراه (اختیاری، نیازمند تأیید مجدد رمز)</div>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={removeItem} disabled={!r.itemId} onChange={(e) => setRemoveItem(e.target.checked)} />
              حذف آگهی مرتبط
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={suspendUser} disabled={!r.reportedUserId} onChange={(e) => setSuspendUser(e.target.checked)} />
              مسدودسازی کاربر مورد گزارش
            </label>
            <p className="text-[11px] text-red-700">همه‌ی اقدام‌ها با هم و به‌صورت اتمیک انجام می‌شوند؛ اگر یکی ممکن نباشد هیچ‌کدام اعمال نمی‌شود.</p>
          </div>
        )}
        <Field label="توضیح تصمیم (در سوابق ثبت می‌شود)" hint="حداقل ۵ نویسه">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={400} />
        </Field>
      </Modal>
    </div>
  );
};

const columns: Column<ReportRow>[] = [
  { key: 'stage', header: 'وضعیت', render: (r) => <Badge tone={stageTone(r.stage)}>{label(REPORT_STAGE_LABELS, r.stage)}</Badge> },
  { key: 'reason', header: 'دلیل', sortKey: 'reason', render: (r) => <span className="font-bold">{label(REPORT_REASON_LABELS, r.reason)}</span> },
  {
    key: 'item',
    header: 'آگهی',
    render: (r) => (
      <div className="min-w-0">
        <div className="truncate max-w-[200px]">{r.itemTitle ?? '—'}</div>
        {r.sameItemReports > 1 && <Badge tone="warn">{fmtNum(r.sameItemReports)} گزارش تکراری</Badge>}
      </div>
    ),
  },
  { key: 'reporter', header: 'گزارش‌دهنده', hideOnMobile: true, render: (r) => r.reporterName },
  { key: 'target', header: 'مورد گزارش', hideOnMobile: true, render: (r) => r.reportedUserName ?? '—' },
  { key: 'assignee', header: 'مسئول', hideOnMobile: true, render: (r) => r.assignedTo ?? <span className="text-neutral-400">—</span> },
  { key: 'created', header: 'ثبت', sortKey: 'createdAt', render: (r) => <DateTime value={r.createdAt} /> },
];

export const ReportsPage: React.FC = () => (
  <ListPage<ReportRow>
    title="گزارش‌های تخلف"
    subtitle="بررسی، ارجاع و نتیجه‌گیری؛ هر تصمیم در سوابق ثبت می‌شود."
    endpoint="/reports"
    columns={columns}
    rowKey={(r) => r.id}
    exportKind="reports"
    exportPermission="export.run"
    defaultSort={{ key: 'createdAt', dir: 'desc' }}
    filters={[
      { key: 'q', label: 'جست‌وجوی عنوان آگهی یا شناسه', type: 'text' },
      { key: 'stage', label: 'همه‌ی وضعیت‌ها', type: 'select', options: Object.entries(REPORT_STAGE_LABELS).map(([value, l]) => ({ value, label: l })) },
      { key: 'reason', label: 'همه‌ی دلایل', type: 'select', options: Object.entries(REPORT_REASON_LABELS).map(([value, l]) => ({ value, label: l })) },
      {
        key: 'assigned',
        label: 'همه‌ی مسئول‌ها',
        type: 'select',
        options: [
          { value: 'me', label: 'ارجاع‌شده به من' },
          { value: 'none', label: 'بدون مسئول' },
        ],
      },
      { key: 'duplicates', label: 'تکراری‌ها', type: 'select', options: [{ value: '1', label: 'آگهی‌های با چند گزارش' }] },
      { key: 'from', label: 'ثبت از', type: 'date' },
      { key: 'to', label: 'ثبت تا', type: 'date' },
    ]}
    detailTitle="رسیدگی به گزارش"
    renderDetail={(ctx) => <ReportDetailView {...ctx} />}
  />
);

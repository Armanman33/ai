import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { adminPost } from '../adminApi';
import { useAdminAuth } from '../AdminAuthContext';
import { AdminHistoryPanel, NotesPanel, StatusHistoryPanel, useRunner, type AdminHistoryEntry, type NoteDto, type StatusHistoryEntry } from '../detailParts';
import { useAdminQuery } from '../hooks';
import { CLAIM_STATUS_LABELS, DELIVERY_STATUS_LABELS, label } from '../labels';
import { ListPage, type DetailContext } from '../ListPage';
import { Badge, Button, Card, CardTitle, DateTime, ErrorState, KV, ReasonDialog, Skeleton, fmtNum, shortId, statusTone, type Column } from '../ui';

interface ClaimRow {
  id: string;
  itemId: string;
  itemTitle: string;
  claimantName: string;
  finderName: string;
  status: string;
  attemptNumber: number;
  verifiedBy: string | null;
  createdAt: string;
  deliveryStatus: string | null;
}

interface ClaimDetail extends ClaimRow {
  verifiedAt: string | null;
  finderNote: string | null;
  questionCount: number;
  chatMessageCount: number;
  attempts: { failedAttempts: number; permanentlyBlocked: boolean; lastAttemptAt: string } | null;
  deliveryId: string | null;
  statusHistory: StatusHistoryEntry[];
  notes: NoteDto[];
  adminHistory: AdminHistoryEntry[];
}

interface RevealedAnswer {
  index: number;
  question: string;
  submittedAnswer: string;
}

const ClaimDetailView: React.FC<DetailContext> = ({ id }) => {
  const { data, loading, error, reload } = useAdminQuery<ClaimDetail>(`/claims/${id}`);
  const { can } = useAdminAuth();
  const run = useRunner(reload);
  const [revealOpen, setRevealOpen] = useState(false);
  const [answers, setAnswers] = useState<RevealedAnswer[] | null>(null);

  if (error && !data) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <Skeleton className="h-64" />;
  const c = data;

  return (
    <div className={loading ? 'opacity-60 space-y-4' : 'space-y-4'}>
      <Card>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg font-black">{c.itemTitle}</h3>
          <Badge tone={statusTone(c.status)}>{label(CLAIM_STATUS_LABELS, c.status)}</Badge>
        </div>
        <dl className="mt-3">
          <KV label="آگهی">
            <Link to={`/admin/items?open=${c.itemId}`} className="hover:underline">
              مشاهده‌ی آگهی
            </Link>
          </KV>
          <KV label="مدعی">{c.claimantName}</KV>
          <KV label="یابنده">{c.finderName}</KV>
          <KV label="شماره‌ی تلاش">{fmtNum(c.attemptNumber)}</KV>
          <KV label="روش تأیید">{c.verifiedBy ? (c.verifiedBy === 'auto' ? 'خودکار (پاسخ‌های درست)' : 'تأیید دستی یابنده') : '—'}</KV>
          <KV label="ثبت درخواست">
            <DateTime value={c.createdAt} />
          </KV>
          <KV label="تعداد پرسش‌ها">{fmtNum(c.questionCount)}</KV>
          <KV label="پیام‌های گفت‌وگو">{fmtNum(c.chatMessageCount)} پیام (متن نمایش داده نمی‌شود)</KV>
          {c.finderNote && <KV label="یادداشت یابنده">{c.finderNote}</KV>}
          {c.attempts && (
            <KV label="پاسخ اشتباه این کاربر برای این آگهی">
              {fmtNum(c.attempts.failedAttempts)} بار {c.attempts.permanentlyBlocked && <Badge tone="danger">قفل دائمی</Badge>}
            </KV>
          )}
          <KV label="تحویل">
            {c.deliveryId ? (
              <Link to={`/admin/deliveries?open=${c.deliveryId}`} className="hover:underline">
                {label(DELIVERY_STATUS_LABELS, c.deliveryStatus)}
              </Link>
            ) : (
              'هنوز شروع نشده'
            )}
          </KV>
        </dl>
      </Card>

      {can('claims.reveal_sensitive') && (
        <Card className="border-amber-200">
          <CardTitle>اطلاعات حساس</CardTitle>
          {answers ? (
            <div className="space-y-3">
              <p className="text-[11px] text-amber-800 bg-amber-50 rounded-lg p-2">
                این پاسخ‌ها فقط در همین صفحه و موقتاً نمایش داده می‌شوند. پاسخ‌های درست یابنده هرگز از سرور خارج نمی‌شود.
              </p>
              {answers.map((a) => (
                <div key={a.index} className="text-sm">
                  <div className="text-xs text-neutral-500">{a.question}</div>
                  <div className="font-bold break-words">{a.submittedAnswer || '—'}</div>
                </div>
              ))}
              <Button small onClick={() => setAnswers(null)}>
                پنهان کردن
              </Button>
            </div>
          ) : (
            <Button small variant="outline" onClick={() => setRevealOpen(true)}>
              <ShieldAlert className="w-4 h-4" aria-hidden /> مشاهده‌ی پاسخ‌های ارسالی مدعی
            </Button>
          )}
        </Card>
      )}

      <NotesPanel endpoint={`/claims/${c.id}/notes`} notes={c.notes} canAdd={can('claims.view')} onAdded={reload} />
      <StatusHistoryPanel entries={c.statusHistory} statusLabels={CLAIM_STATUS_LABELS} />
      <AdminHistoryPanel entries={c.adminHistory} />

      <ReasonDialog
        open={revealOpen}
        title="مشاهده‌ی پاسخ‌های ارسالی مدعی"
        confirmLabel="نمایش پاسخ‌ها"
        minLength={10}
        reasonLabel="دلیل دقیق (مثلاً شماره‌ی شکایت کاربر)"
        description="این عملیات بسیار حساس است، نیازمند تأیید مجدد رمز است و نام شما و دلیل در گزارش فعالیت‌ها ثبت می‌شود. خود پاسخ‌ها در Log ذخیره نمی‌شوند."
        onClose={() => setRevealOpen(false)}
        onSubmit={async (reason) => {
          let got: RevealedAnswer[] = [];
          const ok = await run(async () => {
            const r = await adminPost<{ answers: RevealedAnswer[] }>(`/claims/${c.id}/reveal-answers`, { reason });
            got = r.answers;
          }, 'پاسخ‌ها نمایش داده شد.');
          if (ok) {
            setAnswers(got);
            setRevealOpen(false);
          }
        }}
      />
    </div>
  );
};

const columns: Column<ClaimRow>[] = [
  {
    key: 'item',
    header: 'آگهی',
    render: (c) => (
      <div>
        <div className="font-bold truncate max-w-[220px]">{c.itemTitle}</div>
        <div className="text-[11px] text-neutral-500 font-mono">{shortId(c.id)}</div>
      </div>
    ),
  },
  { key: 'claimant', header: 'مدعی', hideOnMobile: true, render: (c) => c.claimantName },
  { key: 'finder', header: 'یابنده', hideOnMobile: true, render: (c) => c.finderName },
  { key: 'status', header: 'وضعیت', sortKey: 'status', render: (c) => <Badge tone={statusTone(c.status)}>{label(CLAIM_STATUS_LABELS, c.status)}</Badge> },
  { key: 'attempt', header: 'تلاش', sortKey: 'attempt', hideOnMobile: true, render: (c) => fmtNum(c.attemptNumber) },
  { key: 'delivery', header: 'تحویل', hideOnMobile: true, render: (c) => (c.deliveryStatus ? label(DELIVERY_STATUS_LABELS, c.deliveryStatus) : '—') },
  { key: 'created', header: 'ثبت', sortKey: 'createdAt', render: (c) => <DateTime value={c.createdAt} /> },
];

export const ClaimsPage: React.FC = () => (
  <ListPage<ClaimRow>
    title="احراز مالکیت"
    subtitle="پاسخ‌های مدعی و پاسخ‌های درست یابنده در فهرست و جزئیات نمایش داده نمی‌شوند."
    endpoint="/claims"
    columns={columns}
    rowKey={(c) => c.id}
    defaultSort={{ key: 'createdAt', dir: 'desc' }}
    filters={[
      { key: 'q', label: 'جست‌وجوی عنوان آگهی یا شناسه', type: 'text' },
      { key: 'status', label: 'همه‌ی وضعیت‌ها', type: 'select', options: Object.entries(CLAIM_STATUS_LABELS).map(([value, l]) => ({ value, label: l })) },
      { key: 'stale', label: 'معطل‌مانده‌ها', type: 'select', options: [{ value: '1', label: 'در انتظار بیش از ۴۸ ساعت' }] },
      { key: 'from', label: 'ثبت از', type: 'date' },
      { key: 'to', label: 'ثبت تا', type: 'date' },
    ]}
    detailTitle="جزئیات پرونده‌ی مالکیت"
    renderDetail={(ctx) => <ClaimDetailView {...ctx} />}
  />
);

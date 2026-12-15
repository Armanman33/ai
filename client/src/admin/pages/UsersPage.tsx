import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Send } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { AdminApiError, adminPost } from '../adminApi';
import { useAdminAuth } from '../AdminAuthContext';
import { AdminHistoryPanel, NotesPanel, useRunner, type AdminHistoryEntry, type NoteDto } from '../detailParts';
import { useAdminQuery } from '../hooks';
import { ITEM_STATUS_LABELS, REPORT_REASON_LABELS, REPORT_STAGE_LABELS, label } from '../labels';
import { ListPage, type DetailContext } from '../ListPage';
import { Badge, Button, Card, CardTitle, DateTime, ErrorState, Field, KV, Modal, ReasonDialog, Skeleton, Textarea, TextInput, fmtNum, shortId, statusTone, type Column } from '../ui';

interface UserRow {
  id: string;
  displayName: string;
  phone: string;
  createdAt: string;
  isSuspended: boolean;
  isDemo: boolean;
  itemsCount: number;
  alertsCount: number;
  reportsReceived: number;
  lastLoginAt: string | null;
}

interface UserDetail {
  id: string;
  displayName: string;
  phone: string;
  notificationsEnabled: boolean;
  isDemo: boolean;
  isSuspended: boolean;
  suspensionReason: string | null;
  suspendedAt: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  counts: Record<string, number>;
  items: { id: string; title: string; category: string; status: string; createdAt: string; reportsCount: number }[];
  alerts: { id: string; title: string; status: string; createdAt: string }[];
  reportsReceived: { id: string; reason: string; status: string; resolution: string | null; createdAt: string; itemTitle: string | null }[];
  notes: NoteDto[];
  history: AdminHistoryEntry[];
}

const COUNT_LABELS: Record<string, string> = {
  items: 'آگهی ثبت‌شده',
  alerts: 'هشدار ثبت‌شده',
  claimsAsClaimant: 'درخواست مالکیت (به‌عنوان مدعی)',
  claimsAsFinder: 'درخواست مالکیت دریافتی (به‌عنوان یابنده)',
  reportsReceived: 'گزارش دریافتی',
  reportsMade: 'گزارش ثبت‌کرده',
  blockedByOthers: 'مسدودشده توسط دیگران',
};

const UserDetailView: React.FC<DetailContext> = ({ id, reload }) => {
  const { data, loading, error, reload: reloadDetail } = useAdminQuery<UserDetail>(`/users/${id}`);
  const { can } = useAdminAuth();
  const { showToast } = useToast();
  const run = useRunner(() => {
    reloadDetail();
    reload();
  });
  const [dialog, setDialog] = useState<'suspend' | 'unsuspend' | 'phone' | null>(null);
  const [phone, setPhone] = useState<string | null>(null);
  const [msgOpen, setMsgOpen] = useState(false);
  const [msgTitle, setMsgTitle] = useState('');
  const [msgBody, setMsgBody] = useState('');
  const [sending, setSending] = useState(false);

  if (error && !data) return <ErrorState message={error.message} onRetry={reloadDetail} />;
  if (!data) return <Skeleton className="h-64" />;
  const u = data;

  const sendMessage = async () => {
    setSending(true);
    try {
      await adminPost('/notifications/send', { userId: u.id, title: msgTitle, body: msgBody });
      showToast('پیام ارسال شد.', 'success');
      setMsgOpen(false);
      setMsgTitle('');
      setMsgBody('');
    } catch (e) {
      showToast(e instanceof AdminApiError ? e.message : 'ارسال ناموفق بود.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={loading ? 'opacity-60 space-y-4' : 'space-y-4'}>
      <Card>
        <div className="flex items-center justify-between gap-2 mb-2">
          <h3 className="text-lg font-black">{u.displayName}</h3>
          <div className="flex gap-1.5">
            {u.isDemo && <Badge tone="info">نمایشی</Badge>}
            <Badge tone={u.isSuspended ? 'danger' : 'success'}>{u.isSuspended ? 'مسدود' : 'فعال'}</Badge>
          </div>
        </div>
        <dl>
          <KV label="شماره موبایل">
            <span dir="ltr">{phone ?? u.phone}</span>
          </KV>
          <KV label="تاریخ ثبت‌نام">
            <DateTime value={u.createdAt} />
          </KV>
          <KV label="آخرین ورود">
            <DateTime value={u.lastLoginAt} />
          </KV>
          <KV label="اعلان‌ها">{u.notificationsEnabled ? 'فعال' : 'غیرفعال'}</KV>
          {u.isSuspended && (
            <>
              <KV label="دلیل مسدودی">{u.suspensionReason ?? '—'}</KV>
              <KV label="زمان مسدودی">
                <DateTime value={u.suspendedAt} />
              </KV>
            </>
          )}
        </dl>
        <div className="flex flex-wrap gap-2 mt-3">
          {can('users.manage') &&
            (u.isSuspended ? (
              <Button small variant="dark" onClick={() => setDialog('unsuspend')}>
                رفع مسدودی
              </Button>
            ) : (
              <Button small variant="danger" onClick={() => setDialog('suspend')}>
                مسدودسازی کاربر
              </Button>
            ))}
          {can('users.view_pii') && !phone && (
            <Button small variant="outline" onClick={() => setDialog('phone')}>
              <Eye className="w-3.5 h-3.5" aria-hidden /> نمایش شماره‌ی کامل
            </Button>
          )}
          {can('notifications.send') && (
            <Button small variant="outline" onClick={() => setMsgOpen(true)}>
              <Send className="w-3.5 h-3.5" aria-hidden /> ارسال پیام سیستمی
            </Button>
          )}
        </div>
      </Card>

      <Card>
        <CardTitle>آمار حساب</CardTitle>
        <dl>
          {Object.entries(u.counts).map(([k, v]) => (
            <KV key={k} label={COUNT_LABELS[k] ?? k}>
              {fmtNum(v)}
            </KV>
          ))}
        </dl>
      </Card>

      <Card>
        <CardTitle>آگهی‌های اخیر</CardTitle>
        {u.items.length === 0 ? (
          <p className="text-xs text-neutral-500">آگهی‌ای ثبت نکرده است.</p>
        ) : (
          <ul className="space-y-2">
            {u.items.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-2 text-sm">
                <Link to={`/admin/items?open=${i.id}`} className="font-bold underline-offset-2 hover:underline truncate">
                  {i.title}
                </Link>
                <span className="flex items-center gap-1.5 shrink-0">
                  {i.reportsCount > 0 && <Badge tone="danger">{fmtNum(i.reportsCount)} گزارش</Badge>}
                  <Badge tone={statusTone(i.status)}>{label(ITEM_STATUS_LABELS, i.status)}</Badge>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardTitle>گزارش‌های دریافتی</CardTitle>
        {u.reportsReceived.length === 0 ? (
          <p className="text-xs text-neutral-500">گزارشی علیه این کاربر ثبت نشده است.</p>
        ) : (
          <ul className="space-y-2">
            {u.reportsReceived.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 text-sm">
                <Link to={`/admin/reports?open=${r.id}`} className="font-bold hover:underline truncate">
                  {label(REPORT_REASON_LABELS, r.reason)}
                  {r.itemTitle ? ` — ${r.itemTitle}` : ''}
                </Link>
                <Badge tone="neutral">{label(REPORT_STAGE_LABELS, r.status)}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <NotesPanel endpoint={`/users/${u.id}/notes`} notes={u.notes} canAdd={can('users.manage')} onAdded={reloadDetail} />
      <AdminHistoryPanel entries={u.history} />

      <ReasonDialog
        open={dialog === 'suspend'}
        title="مسدودسازی کاربر"
        danger
        confirmLabel="مسدود کن"
        description="کاربر مسدود نمی‌تواند وارد شود، نشست‌های فعالش بسته می‌شود و دیگر آگهی یا هشدار ثبت نمی‌کند. این اقدام قابل بازگشت است و در گزارش فعالیت‌ها ثبت می‌شود."
        onClose={() => setDialog(null)}
        onSubmit={async (reason) => {
          if (await run(() => adminPost(`/users/${u.id}/suspend`, { reason }), 'کاربر مسدود شد.')) setDialog(null);
        }}
      />
      <ReasonDialog
        open={dialog === 'unsuspend'}
        title="رفع مسدودی کاربر"
        confirmLabel="رفع مسدودی"
        onClose={() => setDialog(null)}
        onSubmit={async (reason) => {
          if (await run(() => adminPost(`/users/${u.id}/unsuspend`, { reason }), 'مسدودی برداشته شد.')) setDialog(null);
        }}
      />
      <ReasonDialog
        open={dialog === 'phone'}
        title="نمایش شماره‌ی کامل موبایل"
        confirmLabel="نمایش شماره"
        description="این کار در گزارش فعالیت‌ها همراه با نام شما و دلیل ثبت می‌شود. فقط در صورت نیاز واقعی انجام دهید."
        onClose={() => setDialog(null)}
        onSubmit={async (reason) => {
          let shown = '';
          const ok = await run(async () => {
            const r = await adminPost<{ phone: string }>(`/users/${u.id}/reveal-phone`, { reason });
            shown = r.phone;
          }, 'شماره نمایش داده شد.');
          if (ok) {
            setPhone(shown);
            setDialog(null);
          }
        }}
      />
      <Modal
        open={msgOpen}
        onClose={() => setMsgOpen(false)}
        title={`پیام سیستمی برای ${u.displayName}`}
        footer={
          <>
            <Button onClick={() => setMsgOpen(false)} disabled={sending}>
              انصراف
            </Button>
            <Button variant="dark" loading={sending} disabled={msgTitle.trim().length < 3 || msgBody.trim().length < 5} onClick={sendMessage}>
              ارسال
            </Button>
          </>
        }
      >
        <p className="text-xs text-neutral-500">پیام داخل بخش «اعلان‌ها»ی کاربر نمایش داده می‌شود (پیامک نیست).</p>
        <Field label="عنوان">
          <TextInput value={msgTitle} onChange={(e) => setMsgTitle(e.target.value)} maxLength={80} />
        </Field>
        <Field label="متن پیام" hint="حداکثر ۵۰۰ نویسه">
          <Textarea value={msgBody} onChange={(e) => setMsgBody(e.target.value)} rows={4} maxLength={500} />
        </Field>
      </Modal>
    </div>
  );
};

const columns: Column<UserRow>[] = [
  {
    key: 'name',
    header: 'کاربر',
    sortKey: 'name',
    render: (u) => (
      <div>
        <div className="font-bold">{u.displayName}</div>
        <div className="text-[11px] text-neutral-500 font-mono">{shortId(u.id)}</div>
      </div>
    ),
  },
  { key: 'phone', header: 'موبایل', hideOnMobile: true, render: (u) => <span dir="ltr">{u.phone}</span> },
  { key: 'status', header: 'وضعیت', render: (u) => (u.isSuspended ? <Badge tone="danger">مسدود</Badge> : u.isDemo ? <Badge tone="info">نمایشی</Badge> : <Badge tone="success">فعال</Badge>) },
  { key: 'items', header: 'آگهی', sortKey: 'items', hideOnMobile: true, render: (u) => fmtNum(u.itemsCount) },
  { key: 'alerts', header: 'هشدار', hideOnMobile: true, render: (u) => fmtNum(u.alertsCount) },
  { key: 'reports', header: 'گزارش دریافتی', sortKey: 'reports', render: (u) => (u.reportsReceived > 0 ? <Badge tone="warn">{fmtNum(u.reportsReceived)}</Badge> : '۰') },
  { key: 'created', header: 'ثبت‌نام', sortKey: 'createdAt', hideOnMobile: true, render: (u) => <DateTime value={u.createdAt} /> },
  { key: 'login', header: 'آخرین ورود', sortKey: 'lastLogin', hideOnMobile: true, render: (u) => <DateTime value={u.lastLoginAt} /> },
];

export const UsersPage: React.FC = () => {
  const { can } = useAdminAuth();
  return (
    <ListPage<UserRow>
      title="کاربران"
      subtitle="شماره‌ی موبایل‌ها ماسک‌شده‌اند؛ نمایش شماره‌ی کامل نیاز به مجوز ویژه و ثبت دلیل دارد."
      endpoint="/users"
      columns={columns}
      rowKey={(u) => u.id}
      exportKind="users"
      defaultSort={{ key: 'createdAt', dir: 'desc' }}
      filters={[
        { key: 'q', label: can('users.view_pii') ? 'جست‌وجوی نام، شناسه یا شماره' : 'جست‌وجوی نام یا شناسه', type: 'text' },
        {
          key: 'status',
          label: 'همه‌ی وضعیت‌ها',
          type: 'select',
          options: [
            { value: 'active', label: 'فعال' },
            { value: 'suspended', label: 'مسدود' },
            { value: 'demo', label: 'نمایشی' },
          ],
        },
        { key: 'reported', label: 'گزارش‌شده‌ها', type: 'select', options: [{ value: '1', label: 'فقط دارای گزارش' }] },
        { key: 'from', label: 'ثبت‌نام از', type: 'date' },
      ]}
      detailTitle="جزئیات کاربر"
      renderDetail={(ctx) => <UserDetailView {...ctx} />}
    />
  );
};


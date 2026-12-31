import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Megaphone, MessageSquareText } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { adminPost, type Paged } from '../adminApi';
import { useAdminAuth } from '../AdminAuthContext';
import { useRunner } from '../detailParts';
import { useAdminQuery } from '../hooks';
import { NOTIFICATION_TYPE_LABELS, label } from '../labels';
import { Badge, Button, Card, CardTitle, DataTable, DateTime, ErrorState, Field, Modal, PageHeader, Skeleton, StatCard, Textarea, TextInput, fmtNum, type Column } from '../ui';

interface Overview {
  totals: { last7days: number; last30days: number; unreadTotal: number; usersWithNotificationsEnabled: number };
  byType: { type: string; total: number; read: number }[];
  sms: { provider: string; last7days: { status: string; count: number }[]; recentFailures: { id: string; eventType: string; provider: string; status: string; createdAt: string }[] };
  push: { implemented: boolean };
}

interface NotifRow {
  id: string;
  type: string;
  title: string;
  isRead: boolean;
  createdAt: string;
  userName: string;
}

const columns: Column<NotifRow>[] = [
  { key: 'type', header: 'نوع', render: (n) => <Badge tone="neutral">{label(NOTIFICATION_TYPE_LABELS, n.type)}</Badge> },
  { key: 'title', header: 'عنوان', render: (n) => <span className="font-bold">{n.title}</span> },
  { key: 'user', header: 'کاربر', hideOnMobile: true, render: (n) => n.userName },
  { key: 'read', header: 'وضعیت', render: (n) => (n.isRead ? <Badge tone="success">خوانده‌شده</Badge> : <Badge tone="warn">خوانده‌نشده</Badge>) },
  { key: 'created', header: 'زمان', render: (n) => <DateTime value={n.createdAt} /> },
];

export const NotificationsPage: React.FC = () => {
  const { can } = useAdminAuth();
  const { showToast } = useToast();
  const overview = useAdminQuery<Overview>('/notifications/overview');
  const [page, setPage] = useState(1);
  const [onlySystem, setOnlySystem] = useState(false);
  const list = useAdminQuery<Paged<NotifRow>>('/notifications', { page, system: onlySystem ? '1' : undefined });
  const run = useRunner(() => {
    overview.reload();
    list.reload();
  });
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async () => {
    setBusy(true);
    const ok = await run(async () => {
      const r = await adminPost<{ sent: number }>('/notifications/broadcast', { title: title.trim(), body: body.trim(), confirm });
      showToast(`پیام برای ${fmtNum(r.sent)} کاربر ارسال شد.`, 'success');
    }, 'ارسال همگانی انجام شد.');
    setBusy(false);
    if (ok) {
      setOpen(false);
      setTitle('');
      setBody('');
      setConfirm('');
    }
  };

  if (overview.error && !overview.data) return <ErrorState message={overview.error.message} onRetry={overview.reload} />;
  const ov = overview.data;
  const failed = ov?.sms.last7days.filter((s) => s.status !== 'sent').reduce((a, b) => a + b.count, 0) ?? 0;
  const sent = ov?.sms.last7days.filter((s) => s.status === 'sent').reduce((a, b) => a + b.count, 0) ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="اعلان‌ها و پیامک چی‌کجا"
        subtitle="اعلان‌های داخل سامانه و پیامک‌های ورود و احراز مالکیت بخش اشیای گمشده — پیامک‌های باربری در بخش «ره‌بار» جداگانه مدیریت می‌شوند."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {can('operators.manage') && (
              <Link
                to="/admin/rahbar/sms"
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
              >
                <MessageSquareText className="w-4 h-4 text-emerald-700" aria-hidden /> پیامک‌های ره‌بار
              </Link>
            )}
            {can('notifications.broadcast') && (
              <Button variant="primary" onClick={() => setOpen(true)}>
                <Megaphone className="w-4 h-4" aria-hidden /> پیام همگانی
              </Button>
            )}
          </div>
        }
      />
      {!ov ? (
        <Skeleton className="h-28" />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="اعلان‌های ۷ روز اخیر" value={fmtNum(ov.totals.last7days)} hint={`۳۰ روز: ${fmtNum(ov.totals.last30days)}`} />
            <StatCard label="خوانده‌نشده‌ها" value={fmtNum(ov.totals.unreadTotal)} />
            <StatCard label="کاربران با اعلان فعال" value={fmtNum(ov.totals.usersWithNotificationsEnabled)} />
            <StatCard label="پیامک ۷ روز اخیر" value={`${fmtNum(sent)} موفق`} hint={`${fmtNum(failed)} ناموفق · ارائه‌دهنده: ${ov.sms.provider}`} tone={failed > 0 ? 'warn' : undefined} />
          </div>
          <div className="grid lg:grid-cols-2 gap-4">
            <Card>
              <CardTitle>اعلان‌ها به تفکیک نوع (۳۰ روز اخیر)</CardTitle>
              {ov.byType.length === 0 ? (
                <p className="text-sm text-neutral-500">اعلانی ثبت نشده است.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {ov.byType.map((t) => (
                    <li key={t.type} className="flex items-center justify-between">
                      <span>{label(NOTIFICATION_TYPE_LABELS, t.type)}</span>
                      <span className="text-neutral-600">
                        {fmtNum(t.total)} <span className="text-neutral-400">({fmtNum(t.read)} خوانده‌شده)</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card>
              <CardTitle>خطاهای ارسال پیامک</CardTitle>
              {ov.sms.recentFailures.length === 0 ? (
                <p className="text-sm text-neutral-500">خطایی ثبت نشده است.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {ov.sms.recentFailures.map((f) => (
                    <li key={f.id} className="flex items-center justify-between gap-2">
                      <span>
                        {f.eventType} <Badge tone="danger">{f.status}</Badge>
                      </span>
                      <DateTime value={f.createdAt} />
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-[11px] text-neutral-500 mt-3">شماره‌ی گیرنده و متن پیامک (که ممکن است کد ورود باشد) در پنل نمایش داده نمی‌شود.</p>
              {!ov.push.implemented && <p className="text-[11px] text-neutral-500 mt-1">اعلان Push مرورگر هنوز در سامانه پیاده‌سازی نشده است، پس اشتراک و وضعیت ارسالی برای نمایش وجود ندارد.</p>}
            </Card>
          </div>
        </>
      )}

      <Card padded={false}>
        <div className="flex items-center justify-between p-4 border-b border-neutral-200">
          <h2 className="text-sm font-extrabold">آخرین اعلان‌ها</h2>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={onlySystem}
              onChange={(e) => {
                setOnlySystem(e.target.checked);
                setPage(1);
              }}
            />
            فقط پیام‌های مدیریت
          </label>
        </div>
        <DataTable<NotifRow> columns={columns} data={list.data} loading={list.loading} error={list.error?.message ?? null} onRetry={list.reload} rowKey={(n) => n.id} onPage={setPage} />
      </Card>

      <Modal
        open={open}
        onClose={() => (busy ? undefined : setOpen(false))}
        title="ارسال پیام همگانی"
        wide
        footer={
          <>
            <Button onClick={() => setOpen(false)} disabled={busy}>
              انصراف
            </Button>
            <Button variant="danger" loading={busy} disabled={title.trim().length < 3 || body.trim().length < 5 || confirm !== 'SEND-ALL'} onClick={send}>
              ارسال به همه‌ی کاربران
            </Button>
          </>
        }
      >
        <p className="text-sm text-neutral-600 leading-7">پیام به همه‌ی کاربران غیرمسدود در بخش «اعلان‌ها»ی آن‌ها اضافه می‌شود (پیامک نیست). این کار قابل بازگشت نیست و نیازمند تأیید مجدد رمز است.</p>
        <Field label="عنوان">
          <TextInput value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} />
        </Field>
        <Field label="متن پیام" hint="حداکثر ۵۰۰ نویسه">
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={500} />
        </Field>
        <Field label="برای تأیید، عبارت SEND-ALL را تایپ کنید">
          <TextInput value={confirm} onChange={(e) => setConfirm(e.target.value)} dir="ltr" />
        </Field>
      </Modal>
    </div>
  );
};


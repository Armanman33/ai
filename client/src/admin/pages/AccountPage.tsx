import React, { useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { AdminApiError, adminDelete, adminPost } from '../adminApi';
import { useAdminAuth } from '../AdminAuthContext';
import { useAdminQuery } from '../hooks';
import { ROLE_LABELS, label } from '../labels';
import { Badge, Button, Card, CardTitle, DateTime, ErrorState, Field, KV, PageHeader, TextInput, TableSkeleton } from '../ui';

interface SessionRow {
  id: string;
  createdAt: string;
  lastSeenAt: string;
  ip: string | null;
  userAgent: string | null;
  current: boolean;
}

export const AccountPage: React.FC<{ forced?: boolean }> = ({ forced }) => {
  const { admin, refresh, logout } = useAdminAuth();
  const { showToast } = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sessions = useAdminQuery<{ sessions: SessionRow[] }>(forced ? null : '/auth/sessions');

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (next !== again) {
      setError('تکرار رمز جدید با رمز جدید یکسان نیست.');
      return;
    }
    setBusy(true);
    try {
      await adminPost('/auth/change-password', { currentPassword: current, newPassword: next });
      showToast('رمز عبور تغییر کرد.', 'success');
      setCurrent('');
      setNext('');
      setAgain('');
      await refresh();
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : 'تغییر رمز ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (id: string) => {
    try {
      await adminDelete(`/auth/sessions/${id}`);
      showToast('نشست بسته شد.', 'success');
      sessions.reload();
    } catch (err) {
      showToast(err instanceof AdminApiError ? err.message : 'بستن نشست ناموفق بود.', 'error');
    }
  };

  const revokeOthers = async () => {
    try {
      const r = await adminPost<{ count: number }>('/auth/sessions/revoke-others');
      showToast(`${r.count} نشست دیگر بسته شد.`, 'success');
      sessions.reload();
    } catch (err) {
      showToast(err instanceof AdminApiError ? err.message : 'عملیات ناموفق بود.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader title={forced ? 'تغییر رمز عبور الزامی است' : 'حساب من'} subtitle={forced ? 'برای ادامه، رمز موقتی را با یک رمز شخصی و قوی عوض کنید.' : undefined} />
      {admin && !forced && (
        <Card>
          <dl>
            <KV label="نام کاربری">{admin.username}</KV>
            <KV label="نقش">
              <Badge tone="brand">{label(ROLE_LABELS, admin.role)}</Badge>
            </KV>
            <KV label="آخرین ورود قبلی">
              <DateTime value={admin.lastLoginAt} />
            </KV>
          </dl>
        </Card>
      )}
      <Card>
        <CardTitle>تغییر رمز عبور</CardTitle>
        <form onSubmit={changePassword} className="space-y-3 max-w-md">
          <Field label="رمز عبور فعلی">
            <TextInput type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
          </Field>
          <Field label="رمز عبور جدید" hint="حداقل ۱۲ نویسه، شامل حرف و عدد؛ نه رمز رایج و نه شامل نام کاربری">
            <TextInput type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={12} />
          </Field>
          <Field label="تکرار رمز جدید">
            <TextInput type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required />
          </Field>
          {error && (
            <p className="text-sm text-red-600 font-bold" role="alert">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="submit" variant="primary" loading={busy}>
              ذخیره‌ی رمز جدید
            </Button>
            {forced && (
              <Button onClick={() => void logout()} disabled={busy}>
                خروج
              </Button>
            )}
          </div>
        </form>
      </Card>
      {!forced && (
        <Card padded={false}>
          <div className="p-4 flex items-center justify-between">
            <h2 className="text-sm font-extrabold">نشست‌های فعال من</h2>
            <Button small onClick={revokeOthers}>
              بستن همه‌ی نشست‌های دیگر
            </Button>
          </div>
          {sessions.loading && !sessions.data ? (
            <TableSkeleton rows={2} />
          ) : sessions.error ? (
            <ErrorState message={sessions.error.message} onRetry={sessions.reload} />
          ) : (
            <ul>
              {sessions.data?.sessions.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3 border-t border-neutral-100 text-sm">
                  <div className="min-w-0">
                    <div className="font-bold truncate">
                      {s.userAgent ?? 'مرورگر ناشناس'} {s.current && <Badge tone="success">این نشست</Badge>}
                    </div>
                    <div className="text-xs text-neutral-500">
                      IP: {s.ip ?? '—'} · آخرین فعالیت: <DateTime value={s.lastSeenAt} />
                    </div>
                  </div>
                  {!s.current && (
                    <Button small variant="outline" onClick={() => void revoke(s.id)}>
                      بستن
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
};

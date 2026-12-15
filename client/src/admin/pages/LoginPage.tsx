import React, { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Loader2, ShieldCheck } from 'lucide-react';
import { usePageSeo } from '../../lib/seo';
import { AdminApiError } from '../adminApi';
import { useAdminAuth } from '../AdminAuthContext';
import { Button, Field, TextInput } from '../ui';

export const LoginPage: React.FC = () => {
  usePageSeo({ title: 'ورود به پنل مدیریت | چی‌کجا', description: 'ورود مدیران سامانه چی‌کجا.', robots: 'noindex, nofollow' });
  const { status, login } = useAdminAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = 'ورود به پنل مدیریت | چی‌کجا';
  }, []);

  if (status === 'loading') {
    return (
      <div className="min-h-screen grid place-items-center bg-[#f7f7f5]" role="status" aria-label="در حال بارگذاری">
        <Loader2 className="w-7 h-7 animate-spin text-neutral-400" />
      </div>
    );
  }
  if (status === 'authed') return <Navigate to="/admin" replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(username.trim(), password);
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : 'ورود ناموفق بود.');
      setPassword('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0A0A0A] grid place-items-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm bg-white rounded-3xl p-6 sm:p-8 space-y-4 shadow-2xl" aria-labelledby="admin-login-title">
        <div className="text-center space-y-2">
          <span className="inline-grid place-items-center w-14 h-14 rounded-2xl bg-[#FACC15] text-[#0A0A0A]">
            <ShieldCheck className="w-7 h-7" aria-hidden />
          </span>
          <h1 id="admin-login-title" className="text-xl font-black">
            ورود به پنل مدیریت چی‌کجا
          </h1>
          <p className="text-xs text-neutral-500">فقط برای مدیران و اپراتورهای مجاز</p>
        </div>
        <Field label="نام کاربری">
          <TextInput value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} dir="ltr" required autoFocus />
        </Field>
        <Field label="رمز عبور">
          <TextInput type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" dir="ltr" required />
        </Field>
        {error && (
          <p className="text-sm text-red-600 font-bold" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" className="w-full" loading={busy} disabled={!username || !password}>
          ورود
        </Button>
      </form>
    </div>
  );
};

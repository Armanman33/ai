import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '../context/ToastContext';
import { AdminApiError, adminGet, adminPost, onAdminUnauthenticated, setCsrfToken } from './adminApi';
import { Button, Field, Modal, TextInput } from './ui';

export interface AdminUser {
  id: string;
  username: string;
  displayName: string;
  role: string;
  permissions: string[];
  mustChangePassword: boolean;
  lastLoginAt: string | null;
}

interface AdminAuthValue {
  admin: AdminUser | null;
  status: 'loading' | 'anon' | 'authed';
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  can: (permission: string) => boolean;
  /** اجرای عملیات حساس؛ اگر سرور «تأیید مجدد رمز» بخواهد، پنجره‌ی رمز نشان داده می‌شود و عملیات دوباره اجرا می‌شود */
  withReauth: <T,>(fn: () => Promise<T>) => Promise<T>;
}

const Ctx = createContext<AdminAuthValue | null>(null);

export const AdminAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [status, setStatus] = useState<'loading' | 'anon' | 'authed'>('loading');
  const { showToast } = useToast();

  const applySession = useCallback((data: { admin: AdminUser; csrfToken: string }) => {
    setCsrfToken(data.csrfToken);
    setAdmin(data.admin);
    setStatus('authed');
  }, []);

  const refresh = useCallback(async () => {
    try {
      applySession(await adminGet('/auth/me'));
    } catch {
      setCsrfToken('');
      setAdmin(null);
      setStatus('anon');
    }
  }, [applySession]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // نشست منقضی شد (۲ ساعت بی‌فعالیتی یا ۱۲ ساعت از ورود)
  useEffect(() => {
    onAdminUnauthenticated(() => {
      setCsrfToken('');
      setAdmin(null);
      setStatus((prev) => {
        if (prev === 'authed') showToast('نشست شما پایان یافت. دوباره وارد شوید.', 'info');
        return 'anon';
      });
    });
    return () => onAdminUnauthenticated(null);
  }, [showToast]);

  const login = useCallback(
    async (username: string, password: string) => {
      applySession(await adminPost('/auth/login', { username, password }));
    },
    [applySession]
  );

  const logout = useCallback(async () => {
    try {
      await adminPost('/auth/logout');
    } catch {
      // حتی اگر درخواست شکست بخورد، وضعیت محلی پاک می‌شود
    }
    setCsrfToken('');
    setAdmin(null);
    setStatus('anon');
  }, []);

  const can = useCallback((p: string) => Boolean(admin?.permissions.includes(p)), [admin]);

  // ---------- پنجره‌ی تأیید مجدد رمز ----------
  const [askOpen, setAskOpen] = useState(false);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const [pw, setPw] = useState('');
  const [pwError, setPwError] = useState('');
  const [busy, setBusy] = useState(false);

  const askPassword = useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        resolver.current = resolve;
        setPw('');
        setPwError('');
        setAskOpen(true);
      }),
    []
  );

  const finish = (ok: boolean) => {
    setAskOpen(false);
    resolver.current?.(ok);
    resolver.current = null;
  };

  const submitPassword = async () => {
    setBusy(true);
    setPwError('');
    try {
      await adminPost('/auth/reauth', { password: pw });
      finish(true);
    } catch (e) {
      setPwError(e instanceof AdminApiError ? e.message : 'خطا در تأیید رمز.');
    } finally {
      setBusy(false);
    }
  };

  const withReauth = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T> => {
      try {
        return await fn();
      } catch (e) {
        if (e instanceof AdminApiError && e.code === 'REAUTH_REQUIRED') {
          const ok = await askPassword();
          if (!ok) throw new AdminApiError('تأیید رمز لغو شد.', 0, 'REAUTH_CANCELLED');
          return await fn();
        }
        throw e;
      }
    },
    [askPassword]
  );

  const value = useMemo<AdminAuthValue>(
    () => ({ admin, status, login, logout, refresh, can, withReauth }),
    [admin, status, login, logout, refresh, can, withReauth]
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      <Modal
        open={askOpen}
        onClose={() => finish(false)}
        title="تأیید هویت برای عملیات حساس"
        footer={
          <>
            <Button onClick={() => finish(false)} disabled={busy}>
              انصراف
            </Button>
            <Button variant="dark" loading={busy} disabled={pw.length === 0} onClick={submitPassword}>
              تأیید
            </Button>
          </>
        }
      >
        <p className="text-sm text-neutral-600 leading-7">این عملیات حساس است. برای ادامه، رمز عبور خود را دوباره وارد کنید (تأیید ۱۰ دقیقه معتبر است).</p>
        <Field label="رمز عبور">
          <TextInput
            type="password"
            autoComplete="current-password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && pw && !busy && void submitPassword()}
            autoFocus
          />
        </Field>
        {pwError && (
          <p className="text-sm text-red-600 font-bold" role="alert">
            {pwError}
          </p>
        )}
      </Modal>
    </Ctx.Provider>
  );
};

export function useAdminAuth(): AdminAuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  return v;
}

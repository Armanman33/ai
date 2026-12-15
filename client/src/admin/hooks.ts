import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminApiError, adminGet, type Query } from './adminApi';

export function useDebounced<T>(value: T, delay = 350): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

export interface QueryState<T> {
  data: T | null;
  loading: boolean;
  error: AdminApiError | null;
  reload: () => void;
}

/** دریافت داده با وضعیت loading/error و جلوگیری از اعمال پاسخ‌های قدیمی (race condition) */
export function useAdminQuery<T = any>(path: string | null, params?: Query): QueryState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState<boolean>(path !== null);
  const [error, setError] = useState<AdminApiError | null>(null);
  const [tick, setTick] = useState(0);
  const seq = useRef(0);
  const key = JSON.stringify(params ?? {});

  useEffect(() => {
    if (path === null) {
      setLoading(false);
      return;
    }
    const id = ++seq.current;
    setLoading(true);
    setError(null);
    adminGet<T>(path, params)
      .then((d) => {
        if (seq.current === id) {
          setData(d);
          setLoading(false);
        }
      })
      .catch((e: unknown) => {
        if (seq.current === id) {
          setError(e instanceof AdminApiError ? e : new AdminApiError('خطای ناشناخته', 0, 'UNKNOWN'));
          setLoading(false);
        }
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, key, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, loading, error, reload };
}

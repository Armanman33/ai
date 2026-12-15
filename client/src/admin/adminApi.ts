/**
 * کلاینت API پنل مدیریت.
 * - احراز هویت با کوکی HttpOnly (جاوااسکریپت به آن دسترسی ندارد)؛ هیچ توکنی در localStorage ذخیره نمی‌شود.
 * - توکن CSRF فقط در حافظه‌ی همین صفحه نگه داشته می‌شود و روی هر درخواست تغییردهنده ارسال می‌شود.
 */
export class AdminApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let csrfToken = '';
let unauthenticatedHandler: (() => void) | null = null;

export function setCsrfToken(token: string): void {
  csrfToken = token;
}

export function onAdminUnauthenticated(handler: (() => void) | null): void {
  unauthenticatedHandler = handler;
}

export type Query = Record<string, string | number | boolean | undefined | null>;

export function buildQuery(params?: Query): string {
  if (!params) return '';
  const usp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '' && v !== false) usp.set(k, String(v));
  }
  const s = usp.toString();
  return s ? `?${s}` : '';
}

export async function adminFetch<T = any>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET' && csrfToken) headers['X-CSRF-Token'] = csrfToken;

  let res: Response;
  try {
    res = await fetch(`/api/admin${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw new AdminApiError('ارتباط با سرور برقرار نشد. اینترنت خود را بررسی کنید.', 0, 'NETWORK_ERROR');
  }

  const text = await res.text();
  let json: any = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = {};
  }
  if (!res.ok) {
    const code = String(json.code ?? 'HTTP_ERROR');
    const message = String(json.error ?? 'خطایی رخ داد. دوباره تلاش کنید.');
    if (res.status === 401 && code === 'ADMIN_UNAUTHENTICATED') unauthenticatedHandler?.();
    throw new AdminApiError(message, res.status, code);
  }
  return json as T;
}

export const adminGet = <T = any>(path: string, params?: Query) => adminFetch<T>('GET', path + buildQuery(params));
export const adminPost = <T = any>(path: string, body?: unknown) => adminFetch<T>('POST', path, body ?? {});
export const adminPatch = <T = any>(path: string, body?: unknown) => adminFetch<T>('PATCH', path, body ?? {});
export const adminDelete = <T = any>(path: string) => adminFetch<T>('DELETE', path);

/** دانلود CSV با همان نشست امن؛ نام فایل از هدر سرور خوانده می‌شود */
export async function downloadCsv(kind: string, params?: Query): Promise<void> {
  const res = await fetch(`/api/admin/export/${kind}${buildQuery(params)}`, { credentials: 'same-origin', cache: 'no-store' });
  if (!res.ok) {
    let msg = 'دریافت خروجی ناموفق بود.';
    try {
      msg = (await res.json()).error ?? msg;
    } catch {
      // ignore
    }
    throw new AdminApiError(msg, res.status, 'EXPORT_FAILED');
  }
  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') ?? '';
  const match = /filename="([^"]+)"/.exec(disposition);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = match?.[1] ?? `chikoja-${kind}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

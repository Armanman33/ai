import { AppError } from '../utils/errors.js';

export interface PageParams {
  page: number;
  pageSize: number;
  offset: number;
  orderBy: string;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

function toInt(value: unknown, fallback: number): number {
  const n = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * صفحه‌بندی و مرتب‌سازی امن سمت سرور.
 * ستون مرتب‌سازی فقط از «فهرست مجاز» (whitelist) انتخاب می‌شود؛ هیچ ورودی کاربر مستقیم وارد SQL نمی‌شود.
 */
export function parsePaging(
  query: Record<string, unknown>,
  sortable: Record<string, string>,
  defaultSort: string,
  defaultDir: 'asc' | 'desc' = 'desc'
): PageParams {
  const page = Math.max(1, toInt(query.page, 1));
  const pageSize = Math.min(100, Math.max(1, toInt(query.pageSize, 25)));
  const sortKey = typeof query.sort === 'string' && sortable[query.sort] ? query.sort : defaultSort;
  const dir = query.dir === 'asc' ? 'ASC' : query.dir === 'desc' ? 'DESC' : defaultDir.toUpperCase();
  // ستون دوم برای پایدار بودن ترتیب هنگام برابری مقدارها
  return {
    page,
    pageSize,
    offset: (page - 1) * pageSize,
    orderBy: `${sortable[sortKey]} ${dir}, ${sortable[defaultSort]} DESC`,
  };
}

export function buildPage<T>(items: T[], total: number, p: PageParams): Paged<T> {
  return { items, total, page: p.page, pageSize: p.pageSize, pageCount: Math.max(1, Math.ceil(total / p.pageSize)) };
}

/** الگوی LIKE امن: نویسه‌های % و _ و \ در ورودی کاربر خنثی می‌شوند (همراه ESCAPE '\\') */
export function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export function str(value: unknown, max = 100): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | '' {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : '';
}

/** تاریخ ISO معتبر یا خالی. ورودی «YYYY-MM-DD» هم پذیرفته می‌شود. */
export function isoDate(value: unknown): string {
  if (typeof value !== 'string' || !value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

/** سازنده‌ی ساده‌ی WHERE با پارامتر (بدون الحاق رشته‌ی کاربر) */
export class WhereBuilder {
  private clauses: string[] = [];
  readonly params: (string | number)[] = [];

  add(clause: string, ...params: (string | number)[]): this {
    this.clauses.push(clause);
    this.params.push(...params);
    return this;
  }

  get sql(): string {
    return this.clauses.length ? `WHERE ${this.clauses.join(' AND ')}` : '';
  }
}

export function requireReason(reason: unknown, min = 5, max = 300): string {
  const r = typeof reason === 'string' ? reason.trim() : '';
  if (r.length < min) throw new AppError(400, `دلیل عملیات الزامی است (حداقل ${min} نویسه).`, 'REASON_REQUIRED');
  if (r.length > max) throw new AppError(400, `دلیل عملیات بیش از ${max} نویسه است.`, 'REASON_TOO_LONG');
  return r;
}

export function maskPhone(phone: string): string {
  if (phone.length < 8) return '***';
  return `${phone.slice(0, 4)}***${phone.slice(-3)}`;
}

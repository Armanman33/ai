import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Inbox, Loader2, X } from 'lucide-react';
import { formatJalaliDateTime, toPersianDigits } from '../lib/persian';
import type { Paged } from './adminApi';

export const cx = (...parts: (string | false | null | undefined)[]): string => parts.filter(Boolean).join(' ');

export const fmtNum = (n: number | null | undefined): string =>
  n === null || n === undefined ? '—' : toPersianDigits(n.toLocaleString('en-US')).replace(/,/g, '٬');

export const fmtPct = (n: number | null | undefined): string => (n === null || n === undefined ? '—' : `${toPersianDigits(n)}٪`);

export const shortId = (id: string | null | undefined): string => (id ? id.slice(0, 8) : '—');

// ------------------------------ دکمه ------------------------------
type ButtonVariant = 'primary' | 'navy' | 'emerald' | 'dark' | 'outline' | 'ghost' | 'danger';
const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary: 'bg-[#FACC15] text-[#0A0A0A] hover:bg-[#EAB308] font-extrabold',
  navy: 'bg-[#102A43] text-white hover:bg-[#1B3B5C] font-extrabold shadow-sm',
  emerald: 'bg-emerald-600 text-white hover:bg-emerald-700 font-extrabold shadow-sm',
  dark: 'bg-[#0A0A0A] text-white hover:bg-neutral-800 font-bold',
  outline: 'bg-white text-neutral-800 border border-neutral-300 hover:bg-neutral-50 font-bold',
  ghost: 'bg-transparent text-neutral-700 hover:bg-neutral-100 font-bold',
  danger: 'bg-red-600 text-white hover:bg-red-700 font-bold',
};

export const Button: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; loading?: boolean; small?: boolean }
> = ({ variant = 'outline', loading, small, className, children, disabled, type = 'button', ...rest }) => (
  <button
    type={type}
    disabled={disabled || loading}
    className={cx(
      'inline-flex items-center justify-center gap-1.5 rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] disabled:opacity-50 disabled:cursor-not-allowed',
      small ? 'px-3 py-1.5 text-xs' : 'px-4 py-2.5 text-sm',
      BUTTON_STYLES[variant],
      className
    )}
    {...rest}
  >
    {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
    {children}
  </button>
);

// ------------------------------ نشان وضعیت ------------------------------
export type Tone = 'neutral' | 'success' | 'warn' | 'danger' | 'info' | 'brand';
const TONES: Record<Tone, string> = {
  neutral: 'bg-neutral-100 text-neutral-700 border-neutral-200',
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  warn: 'bg-amber-50 text-amber-800 border-amber-200',
  danger: 'bg-red-50 text-red-700 border-red-200',
  info: 'bg-sky-50 text-sky-700 border-sky-200',
  brand: 'bg-[#FEF3C7] text-[#78350F] border-[#FDE68A]',
};

export const Badge: React.FC<{ tone?: Tone; children: React.ReactNode; className?: string }> = ({ tone = 'neutral', children, className }) => (
  <span className={cx('inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap', TONES[tone], className)}>
    {children}
  </span>
);

export const statusTone = (status: string): Tone => {
  if (['active', 'verified', 'delivered', 'resolved', 'ok', 'success', 'upheld'].includes(status)) return 'success';
  if (['removed', 'rejected', 'down', 'failed', 'denied', 'critical'].includes(status)) return 'danger';
  if (['expired', 'cancelled', 'dismissed', 'closed', 'not_configured'].includes(status)) return 'neutral';
  if (['pending_review', 'claimed', 'new', 'warn', 'degraded', 'needs_info', 'pending_coordination'].includes(status)) return 'warn';
  return 'info';
};

// ------------------------------ کارت و سرتیتر ------------------------------
export const Card: React.FC<{ children: React.ReactNode; className?: string; padded?: boolean }> = ({ children, className, padded = true }) => (
  <section className={cx('bg-white rounded-2xl border border-neutral-200', padded && 'p-4 sm:p-5', className)}>{children}</section>
);

export const CardTitle: React.FC<{ children: React.ReactNode; action?: React.ReactNode }> = ({ children, action }) => (
  <div className="flex items-center justify-between gap-2 mb-3">
    <h2 className="text-sm font-extrabold text-neutral-900">{children}</h2>
    {action}
  </div>
);

export const PageHeader: React.FC<{ title: string; subtitle?: string; actions?: React.ReactNode }> = ({ title, subtitle, actions }) => (
  <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
    <div>
      <h1 className="text-xl sm:text-2xl font-black text-neutral-900">{title}</h1>
      {subtitle && <p className="text-sm text-neutral-500 mt-1">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
);

export const StatCard: React.FC<{ label: string; value: React.ReactNode; hint?: string; tone?: Tone; onClick?: () => void }> = ({ label, value, hint, tone, onClick }) => {
  const classes = cx(
    'text-start bg-white rounded-2xl border border-neutral-200 p-4 w-full',
    onClick && 'hover:border-neutral-400 transition-colors',
    tone === 'danger' && 'border-red-200',
    tone === 'warn' && 'border-amber-200'
  );
  const body = (
    <>
      <div className="text-xs font-bold text-neutral-500">{label}</div>
      <div className="text-2xl font-black text-neutral-900 mt-1.5">{value}</div>
      {hint && <div className="text-[11px] text-neutral-500 mt-1">{hint}</div>}
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className={classes}>
      {body}
    </button>
  ) : (
    <div className={classes}>{body}</div>
  );
};

// ------------------------------ وضعیت‌های بارگذاری / خالی / خطا ------------------------------
export const Skeleton: React.FC<{ className?: string }> = ({ className }) => (
  <div className={cx('animate-pulse bg-neutral-200/70 rounded-xl', className ?? 'h-4 w-full')} aria-hidden />
);

export const TableSkeleton: React.FC<{ rows?: number }> = ({ rows = 6 }) => (
  <div className="space-y-2 p-4" role="status" aria-label="در حال بارگذاری">
    {Array.from({ length: rows }).map((_, i) => (
      <Skeleton key={i} className="h-10 w-full" />
    ))}
  </div>
);

export const EmptyState: React.FC<{ title?: string; hint?: string }> = ({ title = 'موردی یافت نشد', hint }) => (
  <div className="flex flex-col items-center justify-center text-center py-12 px-4 text-neutral-500">
    <Inbox className="w-10 h-10 mb-3 text-neutral-300" aria-hidden />
    <div className="font-bold text-neutral-700">{title}</div>
    {hint && <div className="text-xs mt-1">{hint}</div>}
  </div>
);

export const ErrorState: React.FC<{ message: string; onRetry?: () => void }> = ({ message, onRetry }) => (
  <div className="flex flex-col items-center justify-center text-center py-10 px-4" role="alert">
    <AlertTriangle className="w-9 h-9 text-red-500 mb-2" aria-hidden />
    <div className="font-bold text-neutral-800 text-sm">{message}</div>
    {onRetry && (
      <Button small className="mt-3" onClick={onRetry}>
        تلاش دوباره
      </Button>
    )}
  </div>
);

// ------------------------------ مودال و کشو ------------------------------
function useEscape(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);
}

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}> = ({ open, onClose, title, children, footer, wide }) => {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  useEscape(open, onClose);
  useEffect(() => {
    if (open) ref.current?.focus();
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} aria-hidden />
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cx('relative bg-white rounded-2xl shadow-xl w-full max-h-[90vh] flex flex-col outline-none', wide ? 'max-w-2xl' : 'max-w-md')}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200">
          <h2 id={titleId} className="font-extrabold text-neutral-900">
            {title}
          </h2>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-neutral-100" aria-label="بستن">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto space-y-3">{children}</div>
        {footer && <div className="px-5 py-4 border-t border-neutral-200 flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
};

export const Drawer: React.FC<{ open: boolean; onClose: () => void; title: string; subtitle?: string; children: React.ReactNode }> = ({
  open,
  onClose,
  title,
  subtitle,
  children,
}) => {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  useEscape(open, onClose);
  useEffect(() => {
    if (open) ref.current?.focus();
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60]">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden />
      <aside
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="absolute inset-y-0 left-0 w-full max-w-xl bg-[#f7f7f5] shadow-2xl flex flex-col outline-none"
      >
        <header className="flex items-start justify-between gap-3 px-5 py-4 bg-white border-b border-neutral-200">
          <div className="min-w-0">
            <h2 id={titleId} className="font-black text-neutral-900 truncate">
              {title}
            </h2>
            {subtitle && <p className="text-xs text-neutral-500 mt-0.5 truncate">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-neutral-100 shrink-0" aria-label="بستن">
            <X className="w-5 h-5" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto p-4 space-y-4">{children}</div>
      </aside>
    </div>
  );
};

/** پنجره‌ی تأیید همراه با «دلیل» اجباری؛ برای هر عملیات حساس مدیریتی */
export const ReasonDialog: React.FC<{
  open: boolean;
  title: string;
  description?: React.ReactNode;
  confirmLabel: string;
  danger?: boolean;
  minLength?: number;
  reasonLabel?: string;
  extra?: React.ReactNode;
  onClose: () => void;
  onSubmit: (reason: string) => Promise<void>;
}> = ({ open, title, description, confirmLabel, danger, minLength = 5, reasonLabel = 'دلیل (در سوابق ثبت می‌شود)', extra, onClose, onSubmit }) => {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setReason('');
  }, [open]);
  const valid = reason.trim().length >= minLength;
  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : onClose}
      title={title}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            انصراف
          </Button>
          <Button
            variant={danger ? 'danger' : 'dark'}
            disabled={!valid}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onSubmit(reason.trim());
              } finally {
                setBusy(false);
              }
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {description && <div className="text-sm text-neutral-600 leading-7">{description}</div>}
      {extra}
      <Field label={reasonLabel} hint={`حداقل ${toPersianDigits(minLength)} نویسه`}>
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={300} autoFocus />
      </Field>
    </Modal>
  );
};

// ------------------------------ فرم ------------------------------
export const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode }> = ({ label, hint, children }) => (
  <label className="block">
    <span className="block text-xs font-bold text-neutral-700 mb-1.5">{label}</span>
    {children}
    {hint && <span className="block text-[11px] text-neutral-500 mt-1">{hint}</span>}
  </label>
);

const INPUT = 'w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm focus:outline-none focus:border-[#0A0A0A] focus:ring-2 focus:ring-[#FACC15]/60';

export const TextInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...rest }, ref) => (
  <input ref={ref} className={cx(INPUT, className)} {...rest} />
));
TextInput.displayName = 'TextInput';

export const Textarea: React.FC<React.TextareaHTMLAttributes<HTMLTextAreaElement>> = ({ className, ...rest }) => (
  <textarea className={cx(INPUT, 'resize-y', className)} {...rest} />
);

export const Select: React.FC<React.SelectHTMLAttributes<HTMLSelectElement> & { options: { value: string; label: string }[]; placeholder?: string }> = ({
  options,
  placeholder,
  className,
  ...rest
}) => (
  <select className={cx(INPUT, 'pe-8', className)} {...rest}>
    {placeholder !== undefined && <option value="">{placeholder}</option>}
    {options.map((o) => (
      <option key={o.value} value={o.value}>
        {o.label}
      </option>
    ))}
  </select>
);

// ------------------------------ نمایش داده ------------------------------
export const DateTime: React.FC<{ value: string | null | undefined }> = ({ value }) =>
  value ? (
    <time dateTime={value} title={new Date(value).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' })} className="whitespace-nowrap">
      {formatJalaliDateTime(value)}
    </time>
  ) : (
    <span className="text-neutral-400">—</span>
  );

export const KV: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-start justify-between gap-4 py-2 border-b border-neutral-100 last:border-0 text-sm">
    <dt className="text-neutral-500 shrink-0">{label}</dt>
    <dd className="font-bold text-neutral-900 text-end break-words min-w-0">{children}</dd>
  </div>
);

export const Section: React.FC<{ title: string; children: React.ReactNode; action?: React.ReactNode }> = ({ title, children, action }) => (
  <Card>
    <CardTitle action={action}>{title}</CardTitle>
    {children}
  </Card>
);

// ------------------------------ جدول و صفحه‌بندی ------------------------------
export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => React.ReactNode;
  sortKey?: string;
  className?: string;
  hideOnMobile?: boolean;
}

export const Pagination: React.FC<{ page: number; pageCount: number; total: number; onPage: (p: number) => void }> = ({ page, pageCount, total, onPage }) => (
  <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-neutral-200 text-xs text-neutral-600">
    <span>{fmtNum(total)} مورد</span>
    <div className="flex items-center gap-2">
      <Button small variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="صفحه‌ی قبل">
        <ChevronRight className="w-4 h-4" />
      </Button>
      <span className="font-bold">
        {fmtNum(page)} از {fmtNum(pageCount)}
      </span>
      <Button small variant="outline" disabled={page >= pageCount} onClick={() => onPage(page + 1)} aria-label="صفحه‌ی بعد">
        <ChevronLeft className="w-4 h-4" />
      </Button>
    </div>
  </div>
);

export function DataTable<T>({
  columns,
  data,
  loading,
  error,
  onRetry,
  rowKey,
  onRowClick,
  sort,
  onSort,
  onPage,
  selection,
}: {
  columns: Column<T>[];
  data: Paged<T> | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  sort?: { key: string; dir: 'asc' | 'desc' };
  onSort?: (key: string) => void;
  onPage: (p: number) => void;
  selection?: { selected: Set<string>; toggle: (id: string) => void; toggleAll: (ids: string[]) => void };
}) {
  if (error && !data) return <ErrorState message={error} onRetry={onRetry} />;
  if (loading && !data) return <TableSkeleton />;
  if (!data || data.items.length === 0) return <EmptyState hint="فیلترها را تغییر دهید یا جست‌وجو را ساده‌تر کنید." />;
  const ids = data.items.map(rowKey);
  const allSelected = selection ? ids.every((id) => selection.selected.has(id)) : false;
  return (
    <div className={cx(loading && 'opacity-60 transition-opacity')}>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-neutral-500 bg-neutral-50 border-b border-neutral-200">
              {selection && (
                <th className="w-10 px-3 py-2.5">
                  <input type="checkbox" checked={allSelected} onChange={() => selection.toggleAll(ids)} aria-label="انتخاب همه" />
                </th>
              )}
              {columns.map((c) => (
                <th key={c.key} className={cx('text-start font-bold px-3 py-2.5 whitespace-nowrap', c.hideOnMobile && 'hidden md:table-cell', c.className)}>
                  {c.sortKey && onSort ? (
                    <button type="button" onClick={() => onSort(c.sortKey!)} className="inline-flex items-center gap-1 hover:text-neutral-900">
                      {c.header}
                      {sort?.key === c.sortKey && <span aria-hidden>{sort.dir === 'asc' ? '▲' : '▼'}</span>}
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.items.map((row) => {
              const id = rowKey(row);
              return (
                <tr
                  key={id}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  onKeyDown={onRowClick ? (e) => e.key === 'Enter' && onRowClick(row) : undefined}
                  tabIndex={onRowClick ? 0 : undefined}
                  className={cx('border-b border-neutral-100 last:border-0', onRowClick && 'hover:bg-[#FEF9E7] cursor-pointer focus-visible:bg-[#FEF9E7] outline-none')}
                >
                  {selection && (
                    <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" checked={selection.selected.has(id)} onChange={() => selection.toggle(id)} aria-label="انتخاب ردیف" />
                    </td>
                  )}
                  {columns.map((c) => (
                    <td key={c.key} className={cx('px-3 py-2.5 align-middle', c.hideOnMobile && 'hidden md:table-cell', c.className)}>
                      {c.render(row)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Pagination page={data.page} pageCount={data.pageCount} total={data.total} onPage={onPage} />
    </div>
  );
}

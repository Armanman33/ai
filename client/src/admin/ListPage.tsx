import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { AdminApiError, downloadCsv, type Paged } from './adminApi';
import { useAdminQuery, useDebounced } from './hooks';
import { useAdminAuth } from './AdminAuthContext';
import { Button, Card, DataTable, Drawer, PageHeader, Select, TextInput, type Column } from './ui';

export interface FilterDef {
  key: string;
  label: string;
  type: 'text' | 'select' | 'date';
  options?: { value: string; label: string }[];
  placeholder?: string;
}

export interface DetailContext {
  id: string;
  close: () => void;
  reload: () => void;
}

interface Props<T> {
  title: string;
  subtitle?: string;
  endpoint: string;
  columns: Column<T>[];
  filters: FilterDef[];
  rowKey: (row: T) => string;
  defaultSort?: { key: string; dir: 'asc' | 'desc' };
  exportKind?: string;
  exportPermission?: string;
  detailTitle?: string;
  renderDetail?: (ctx: DetailContext) => React.ReactNode;
  headerActions?: React.ReactNode;
  /** عملیات گروهی؛ وقتی تعریف شود ستون انتخاب نمایش داده می‌شود */
  bulkBar?: (selected: string[], done: () => void) => React.ReactNode;
  /** فیلترهای ثابتی که همیشه به درخواست اضافه می‌شوند (مثلاً دسته‌ی خاص) */
  fixedParams?: Record<string, string>;
}

/**
 * صفحه‌ی فهرست عمومی: جست‌وجو، فیلتر، مرتب‌سازی و صفحه‌بندی سمت سرور.
 * همه‌ی وضعیت‌ها در آدرس صفحه (URL) ذخیره می‌شود؛ پس لینک‌ها قابل اشتراک‌گذاری‌اند و دکمه‌ی «برگشت» درست کار می‌کند.
 */
export function ListPage<T>({
  title,
  subtitle,
  endpoint,
  columns,
  filters,
  rowKey,
  defaultSort,
  exportKind,
  exportPermission = 'export.run',
  detailTitle,
  renderDetail,
  headerActions,
  bulkBar,
  fixedParams,
}: Props<T>) {
  const [sp, setSp] = useSearchParams();
  const { can } = useAdminAuth();
  const { showToast } = useToast();
  const [exporting, setExporting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const params = useMemo(() => {
    const p: Record<string, string> = { ...fixedParams };
    for (const f of filters) {
      const v = sp.get(f.key);
      if (v) p[f.key] = v;
    }
    const page = sp.get('page');
    if (page) p.page = page;
    p.sort = sp.get('sort') ?? defaultSort?.key ?? '';
    p.dir = sp.get('dir') ?? defaultSort?.dir ?? '';
    return p;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp, fixedParams]);

  const { data, loading, error, reload } = useAdminQuery<Paged<T>>(endpoint, params);

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    if (!('page' in patch)) next.delete('page');
    setSp(next, { replace: true });
  };

  // ورودی‌های متنی محلی و debounce شده تا با هر کلید درخواست ارسال نشود
  const textFilters = filters.filter((f) => f.type === 'text');
  const [texts, setTexts] = useState<Record<string, string>>(() => Object.fromEntries(textFilters.map((f) => [f.key, sp.get(f.key) ?? ''])));
  const debounced = useDebounced(texts);
  useEffect(() => {
    const patch: Record<string, string | null> = {};
    let changed = false;
    for (const f of textFilters) {
      const cur = sp.get(f.key) ?? '';
      if ((debounced[f.key] ?? '') !== cur) {
        patch[f.key] = debounced[f.key] || null;
        changed = true;
      }
    }
    if (changed) update(patch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const sortKey = params.sort || undefined;
  const sort = sortKey ? { key: sortKey, dir: (params.dir === 'asc' ? 'asc' : 'desc') as 'asc' | 'desc' } : undefined;
  const openId = sp.get('open');
  const closeDetail = () => update({ open: null, page: sp.get('page') });

  const doExport = async () => {
    if (!exportKind) return;
    setExporting(true);
    try {
      const { page: _p, sort: _s, dir: _d, ...filterOnly } = params;
      await downloadCsv(exportKind, filterOnly);
      showToast('فایل CSV دریافت شد.', 'success');
    } catch (e) {
      showToast(e instanceof AdminApiError ? e.message : 'دریافت خروجی ناموفق بود.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const activeFilterCount = filters.filter((f) => sp.get(f.key)).length;

  return (
    <div>
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={
          <>
            {headerActions}
            {exportKind && can(exportPermission) && (
              <Button variant="outline" onClick={doExport} loading={exporting}>
                <Download className="w-4 h-4" aria-hidden />
                خروجی CSV
              </Button>
            )}
          </>
        }
      />
      <Card padded={false}>
        <div className="p-4 border-b border-neutral-200">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {filters.map((f) =>
              f.type === 'text' ? (
                <TextInput
                  key={f.key}
                  type="search"
                  placeholder={f.placeholder ?? f.label}
                  aria-label={f.label}
                  value={texts[f.key] ?? ''}
                  onChange={(e) => setTexts((t) => ({ ...t, [f.key]: e.target.value }))}
                />
              ) : f.type === 'select' ? (
                <Select key={f.key} aria-label={f.label} placeholder={f.label} options={f.options ?? []} value={sp.get(f.key) ?? ''} onChange={(e) => update({ [f.key]: e.target.value })} />
              ) : (
                <label key={f.key} className="flex items-center gap-2 text-xs text-neutral-500">
                  <span className="shrink-0">{f.label}</span>
                  <TextInput type="date" value={(sp.get(f.key) ?? '').slice(0, 10)} onChange={(e) => update({ [f.key]: e.target.value ? new Date(`${e.target.value}T00:00:00`).toISOString() : null })} />
                </label>
              )
            )}
          </div>
          {activeFilterCount > 0 && (
            <button
              type="button"
              className="mt-3 text-xs font-bold text-neutral-600 underline"
              onClick={() => {
                setTexts(Object.fromEntries(textFilters.map((f) => [f.key, ''])));
                const next = new URLSearchParams();
                if (openId) next.set('open', openId);
                setSp(next, { replace: true });
              }}
            >
              پاک کردن فیلترها
            </button>
          )}
        </div>
        {bulkBar && selected.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 px-4 py-3 bg-[#FEF9E7] border-b border-[#FDE68A] text-sm">
            <b>{selected.size}</b> مورد انتخاب شده
            {bulkBar([...selected], () => {
              setSelected(new Set());
              reload();
            })}
          </div>
        )}
        <DataTable<T>
          columns={columns}
          data={data}
          loading={loading}
          error={error ? error.message : null}
          onRetry={reload}
          rowKey={rowKey}
          sort={sort}
          onSort={(key) => update({ sort: key, dir: sort?.key === key && sort.dir === 'desc' ? 'asc' : 'desc' })}
          onPage={(p) => update({ page: String(p) })}
          onRowClick={renderDetail ? (row) => update({ open: rowKey(row), page: sp.get('page') }) : undefined}
          selection={
            bulkBar
              ? {
                  selected,
                  toggle: (id) =>
                    setSelected((s) => {
                      const n = new Set(s);
                      if (n.has(id)) n.delete(id);
                      else n.add(id);
                      return n;
                    }),
                  toggleAll: (ids) =>
                    setSelected((s) => {
                      const all = ids.every((i) => s.has(i));
                      const n = new Set(s);
                      for (const i of ids) {
                        if (all) n.delete(i);
                        else n.add(i);
                      }
                      return n;
                    }),
                }
              : undefined
          }
        />
      </Card>
      {renderDetail && (
        <Drawer open={Boolean(openId)} onClose={closeDetail} title={detailTitle ?? 'جزئیات'} subtitle={openId ? `شناسه: ${openId.slice(0, 8)}` : undefined}>
          {openId && renderDetail({ id: openId, close: closeDetail, reload })}
        </Drawer>
      )}
    </div>
  );
}

/**
 * ساخت CSV امن.
 * - جلوگیری از CSV/Formula Injection: سلولی که با = + - @ یا Tab/CR شروع شود با ' شروع می‌شود.
 * - BOM در ابتدا تا Excel فارسی را درست باز کند.
 */
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let s = typeof value === 'string' ? value : String(value);
  if (FORMULA_START.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(columns: { key: string; label: string }[], rows: Record<string, unknown>[]): string {
  const header = columns.map((c) => csvCell(c.label)).join(',');
  const body = rows.map((row) => columns.map((c) => csvCell(row[c.key])).join(',')).join('\r\n');
  return '\uFEFF' + header + '\r\n' + body + (rows.length ? '\r\n' : '');
}

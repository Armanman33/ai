import { getDb } from '../../db/database.js';
import type { Permission } from '../permissions.js';
import { likePattern, str } from '../queryUtils.js';

export interface SearchHit {
  kind: 'user' | 'item' | 'report' | 'claim' | 'delivery' | 'alert';
  id: string;
  title: string;
  subtitle: string;
  link: string;
}

/** جست‌وجوی سراسری؛ فقط در بخش‌هایی که مدیر مجوز دیدنشان را دارد جست‌وجو می‌کند */
export function globalSearch(queryRaw: unknown, permissions: ReadonlySet<Permission>): SearchHit[] {
  const q = str(queryRaw, 60);
  if (q.length < 2) return [];
  const like = likePattern(q);
  const db = getDb();
  const hits: SearchHit[] = [];

  if (permissions.has('users.view')) {
    const rows = db
      .prepare(`SELECT id, display_name, is_suspended FROM users WHERE display_name LIKE ? ESCAPE '\\' OR id LIKE ? ESCAPE '\\' LIMIT 5`)
      .all(like, like) as unknown as { id: string; display_name: string; is_suspended: number }[];
    for (const r of rows) {
      hits.push({ kind: 'user', id: r.id, title: r.display_name, subtitle: r.is_suspended ? 'کاربر مسدود' : 'کاربر', link: `/admin/users?open=${r.id}` });
    }
  }
  if (permissions.has('items.view')) {
    const rows = db
      .prepare(`SELECT id, title, status FROM found_items WHERE title LIKE ? ESCAPE '\\' OR id LIKE ? ESCAPE '\\' LIMIT 5`)
      .all(like, like) as unknown as { id: string; title: string; status: string }[];
    for (const r of rows) hits.push({ kind: 'item', id: r.id, title: r.title, subtitle: `آگهی (${r.status})`, link: `/admin/items?open=${r.id}` });
  }
  if (permissions.has('alerts.view')) {
    const rows = db
      .prepare(`SELECT id, title, status FROM lost_alerts WHERE title LIKE ? ESCAPE '\\' OR id LIKE ? ESCAPE '\\' LIMIT 5`)
      .all(like, like) as unknown as { id: string; title: string; status: string }[];
    for (const r of rows) hits.push({ kind: 'alert', id: r.id, title: r.title, subtitle: `هشدار (${r.status})`, link: `/admin/alerts?open=${r.id}` });
  }
  if (permissions.has('reports.view')) {
    const rows = db
      .prepare(`SELECT id, reason FROM reports WHERE id LIKE ? ESCAPE '\\' LIMIT 5`)
      .all(like) as unknown as { id: string; reason: string }[];
    for (const r of rows) hits.push({ kind: 'report', id: r.id, title: `گزارش ${r.id.slice(0, 8)}`, subtitle: r.reason, link: `/admin/reports?open=${r.id}` });
  }
  if (permissions.has('claims.view')) {
    const rows = db
      .prepare(`SELECT id, status FROM ownership_claims WHERE id LIKE ? ESCAPE '\\' LIMIT 5`)
      .all(like) as unknown as { id: string; status: string }[];
    for (const r of rows) hits.push({ kind: 'claim', id: r.id, title: `پرونده ${r.id.slice(0, 8)}`, subtitle: r.status, link: `/admin/claims?open=${r.id}` });
  }
  if (permissions.has('deliveries.view')) {
    const rows = db
      .prepare(`SELECT id, status FROM deliveries WHERE id LIKE ? ESCAPE '\\' LIMIT 5`)
      .all(like) as unknown as { id: string; status: string }[];
    for (const r of rows) hits.push({ kind: 'delivery', id: r.id, title: `تحویل ${r.id.slice(0, 8)}`, subtitle: r.status, link: `/admin/deliveries?open=${r.id}` });
  }
  return hits;
}

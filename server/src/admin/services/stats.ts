import { CONFIG } from '../../config.js';
import { getDb } from '../../db/database.js';
import { AppError } from '../../utils/errors.js';
import { CATEGORY_IDS } from './items.js';
import { PENDING_CLAIM_WARN_HOURS, STALLED_HOURS } from './claims.js';

/** تهران UTC+03:30 است. روزهای آمار بر اساس «روز تهران» محاسبه می‌شوند، نه UTC. */
const TEHRAN_OFFSET_MIN = 210;
const MIN = 60_000;
const DAY = 86_400_000;

const dayExpr = (col: string) => `substr(datetime(${col}, '+${TEHRAN_OFFSET_MIN} minutes'), 1, 10)`;

function tehranMidnightUtc(ms: number): number {
  const t = new Date(ms + TEHRAN_OFFSET_MIN * MIN);
  return Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()) - TEHRAN_OFFSET_MIN * MIN;
}

/** فهرست روزهای تهران (YYYY-MM-DD) از آغاز بازه تا پایان آن */
function enumerateDays(fromMs: number, toMs: number): string[] {
  const out: string[] = [];
  const start = tehranMidnightUtc(fromMs);
  const end = tehranMidnightUtc(toMs);
  for (let t = start; t <= end; t += DAY) {
    out.push(new Date(t + TEHRAN_OFFSET_MIN * MIN).toISOString().slice(0, 10));
  }
  return out;
}

interface DemoFilter {
  u: string;
  fi: string;
  la: string;
  cl: string;
  dl: string;
  rp: string;
}

function demoFilter(includeDemo: boolean): DemoFilter {
  if (includeDemo) return { u: '1=1', fi: '1=1', la: '1=1', cl: '1=1', dl: '1=1', rp: '1=1' };
  return {
    u: 'is_demo = 0',
    fi: 'is_demo = 0',
    la: 'is_demo = 0',
    cl: `item_id IN (SELECT id FROM found_items WHERE is_demo = 0)`,
    dl: `item_id IN (SELECT id FROM found_items WHERE is_demo = 0)`,
    rp: `reporter_id IN (SELECT id FROM users WHERE is_demo = 0)`,
  };
}

function count(sql: string, ...params: (string | number)[]): number {
  return (getDb().prepare(sql).get(...params) as unknown as { c: number }).c;
}

function series(table: string, col: string, cond: string, fromIso: string, days: string[], toIso?: string): number[] {
  const rows = getDb()
    .prepare(
      `SELECT ${dayExpr(col)} AS d, COUNT(*) AS c FROM ${table}
       WHERE ${col} >= ? ${toIso ? `AND ${col} <= ?` : ''} AND ${cond} GROUP BY d`
    )
    .all(...(toIso ? [fromIso, toIso] : [fromIso])) as unknown as { d: string; c: number }[];
  const map = new Map(rows.map((r) => [r.d, r.c]));
  return days.map((d) => map.get(d) ?? 0);
}

export const RANGE_OPTIONS = [7, 30, 90, 365] as const;

export function parseDays(value: unknown): number {
  const n = Number.parseInt(String(value ?? ''), 10);
  return (RANGE_OPTIONS as readonly number[]).includes(n) ? n : 30;
}

export function getDashboard(daysRaw: unknown, includeDemo: boolean) {
  const days = parseDays(daysRaw);
  const D = demoFilter(includeDemo);
  const now = Date.now();
  const startMs = tehranMidnightUtc(now) - (days - 1) * DAY;
  const fromIso = new Date(startMs).toISOString();
  const dates = enumerateDays(startMs, now);
  const todayStart = new Date(tehranMidnightUtc(now)).toISOString();
  const since7 = new Date(tehranMidnightUtc(now) - 6 * DAY).toISOString();
  const since30 = new Date(tehranMidnightUtc(now) - 29 * DAY).toISOString();

  const activeUsers30 = count(
    `SELECT COUNT(DISTINCT user_id) AS c FROM sessions WHERE created_at >= ? AND user_id IN (SELECT id FROM users WHERE ${D.u})`,
    since30
  );

  const itemStatus = (s: string) => count(`SELECT COUNT(*) AS c FROM found_items WHERE status = ? AND ${D.fi}`, s);
  const claimStatus = (s: string) => count(`SELECT COUNT(*) AS c FROM ownership_claims WHERE status = ? AND ${D.cl}`, s);
  const stalledBefore = new Date(now - STALLED_HOURS * 3600_000).toISOString();

  const counters = {
    users: {
      total: count(`SELECT COUNT(*) AS c FROM users WHERE ${D.u}`),
      newToday: count(`SELECT COUNT(*) AS c FROM users WHERE created_at >= ? AND ${D.u}`, todayStart),
      new7days: count(`SELECT COUNT(*) AS c FROM users WHERE created_at >= ? AND ${D.u}`, since7),
      new30days: count(`SELECT COUNT(*) AS c FROM users WHERE created_at >= ? AND ${D.u}`, since30),
      active30days: activeUsers30,
      suspended: count(`SELECT COUNT(*) AS c FROM users WHERE is_suspended = 1 AND ${D.u}`),
    },
    items: {
      total: count(`SELECT COUNT(*) AS c FROM found_items WHERE ${D.fi}`),
      active: itemStatus('active'),
      expired: itemStatus('expired'),
      claimed: itemStatus('claimed'),
      delivered: itemStatus('delivered'),
      removed: itemStatus('removed'),
    },
    alerts: {
      total: count(`SELECT COUNT(*) AS c FROM lost_alerts WHERE ${D.la}`),
      active: count(`SELECT COUNT(*) AS c FROM lost_alerts WHERE status = 'active' AND ${D.la}`),
      expired: count(`SELECT COUNT(*) AS c FROM lost_alerts WHERE status = 'expired' AND ${D.la}`),
      resolved: count(`SELECT COUNT(*) AS c FROM lost_alerts WHERE status = 'resolved' AND ${D.la}`),
    },
    claims: {
      total: count(`SELECT COUNT(*) AS c FROM ownership_claims WHERE ${D.cl}`),
      pendingReview: claimStatus('pending_review'),
      verified: claimStatus('verified'),
      rejected: claimStatus('rejected'),
      cancelled: claimStatus('cancelled'),
    },
    deliveries: {
      total: count(`SELECT COUNT(*) AS c FROM deliveries WHERE ${D.dl}`),
      delivered: count(`SELECT COUNT(*) AS c FROM deliveries WHERE status = 'delivered' AND ${D.dl}`),
      inProgress: count(`SELECT COUNT(*) AS c FROM deliveries WHERE status != 'delivered' AND ${D.dl}`),
      stalled: count(`SELECT COUNT(*) AS c FROM deliveries WHERE status != 'delivered' AND updated_at < ? AND ${D.dl}`, stalledBefore),
    },
    reports: {
      total: count(`SELECT COUNT(*) AS c FROM reports WHERE ${D.rp}`),
      unreviewed: count(`SELECT COUNT(*) AS c FROM reports WHERE status = 'open' AND ${D.rp}`),
      inReview: count(`SELECT COUNT(*) AS c FROM reports WHERE status = 'reviewed' AND ${D.rp}`),
      resolved: count(`SELECT COUNT(*) AS c FROM reports WHERE status = 'resolved' AND ${D.rp}`),
    },
  };

  const nonRemoved = counters.items.total - counters.items.removed;
  const successRate = nonRemoved > 0 ? Math.round((counters.items.delivered / nonRemoved) * 1000) / 10 : null;

  const byCategory = getDb()
    .prepare(
      `SELECT category, COUNT(*) AS total, SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS delivered
       FROM found_items WHERE created_at >= ? AND ${D.fi} GROUP BY category ORDER BY total DESC`
    )
    .all(fromIso) as unknown as { category: string; total: number; delivered: number }[];

  const topAreas = getDb()
    .prepare(
      `SELECT area_name, COUNT(*) AS c FROM found_items WHERE created_at >= ? AND ${D.fi}
       GROUP BY area_name ORDER BY c DESC LIMIT 12`
    )
    .all(fromIso) as unknown as { area_name: string; c: number }[];

  const points = getDb()
    .prepare(
      `SELECT ROUND(lat, 3) AS lat, ROUND(lng, 3) AS lng, COUNT(*) AS c FROM found_items
       WHERE created_at >= ? AND ${D.fi} GROUP BY ROUND(lat, 3), ROUND(lng, 3) ORDER BY c DESC LIMIT 400`
    )
    .all(fromIso) as unknown as { lat: number; lng: number; c: number }[];

  const recent = getDb()
    .prepare(
      `SELECT * FROM (
         SELECT * FROM (SELECT 'user_signup' AS kind, created_at AS at, display_name AS label, id AS ref FROM users WHERE ${D.u} ORDER BY created_at DESC LIMIT 12)
         UNION ALL SELECT * FROM (SELECT 'item_created', created_at, title, id FROM found_items WHERE ${D.fi} ORDER BY created_at DESC LIMIT 12)
         UNION ALL SELECT * FROM (SELECT 'alert_created', created_at, title, id FROM lost_alerts WHERE ${D.la} ORDER BY created_at DESC LIMIT 12)
         UNION ALL SELECT * FROM (SELECT 'claim_submitted', c.created_at, fi.title, c.id FROM ownership_claims c JOIN found_items fi ON fi.id = c.item_id WHERE ${D.cl.replace(/item_id/g, 'c.item_id')} ORDER BY c.created_at DESC LIMIT 12)
         UNION ALL SELECT * FROM (SELECT 'report_created', created_at, reason, id FROM reports WHERE ${D.rp} ORDER BY created_at DESC LIMIT 12)
         UNION ALL SELECT * FROM (SELECT 'delivery_completed', d.delivered_at, fi.title, d.id FROM deliveries d JOIN found_items fi ON fi.id = d.item_id WHERE d.delivered_at IS NOT NULL AND ${D.dl.replace(/item_id/g, 'd.item_id')} ORDER BY d.delivered_at DESC LIMIT 12)
         UNION ALL SELECT * FROM (SELECT 'item_removed', created_at, note, entity_id FROM audit_logs WHERE entity_type = 'item' AND to_status = 'removed' ORDER BY created_at DESC LIMIT 12)
       ) ORDER BY at DESC LIMIT 15`
    )
    .all() as unknown as { kind: string; at: string; label: string; ref: string }[];

  return {
    range: { days, from: fromIso, includeDemo },
    counters,
    successRate,
    series: {
      dates,
      signups: series('users', 'created_at', D.u, fromIso, dates),
      items: series('found_items', 'created_at', D.fi, fromIso, dates),
      alerts: series('lost_alerts', 'created_at', D.la, fromIso, dates),
      claims: series('ownership_claims', 'created_at', D.cl, fromIso, dates),
      reports: series('reports', 'created_at', D.rp, fromIso, dates),
      deliveries: series('deliveries', 'delivered_at', `delivered_at IS NOT NULL AND ${D.dl}`, fromIso, dates),
    },
    byCategory: byCategory.map((c) => ({ category: c.category, total: c.total, delivered: c.delivered ?? 0 })),
    topAreas: topAreas.map((a) => ({ area: a.area_name, count: a.c })),
    geoPoints: points.map((p) => ({ lat: p.lat, lng: p.lng, count: p.c })),
    recentActivity: recent.map((r) => ({ kind: r.kind, at: r.at, label: r.label, ref: r.ref })),
    attention: getAttention(D),
  };
}

export interface AttentionItem {
  id: string;
  severity: 'info' | 'warn' | 'critical';
  title: string;
  count: number;
  link: string;
}

function getAttention(D: DemoFilter): AttentionItem[] {
  const out: AttentionItem[] = [];
  const now = Date.now();
  const unreviewed = count(`SELECT COUNT(*) AS c FROM reports WHERE status = 'open' AND ${D.rp}`);
  if (unreviewed > 0) {
    out.push({
      id: 'reports_open',
      severity: unreviewed >= 10 ? 'critical' : 'warn',
      title: 'گزارش تخلف بررسی‌نشده',
      count: unreviewed,
      link: '/admin/reports?stage=new',
    });
  }
  const last24 = count(`SELECT COUNT(*) AS c FROM reports WHERE created_at >= ? AND ${D.rp}`, new Date(now - DAY).toISOString());
  const prev7 = count(
    `SELECT COUNT(*) AS c FROM reports WHERE created_at >= ? AND created_at < ? AND ${D.rp}`,
    new Date(now - 8 * DAY).toISOString(),
    new Date(now - DAY).toISOString()
  );
  if (last24 >= 5 && last24 >= (prev7 / 7) * 3) {
    out.push({ id: 'reports_spike', severity: 'critical', title: 'افزایش غیرعادی گزارش‌ها در ۲۴ ساعت اخیر', count: last24, link: '/admin/reports' });
  }
  const stale = count(
    `SELECT COUNT(*) AS c FROM ownership_claims WHERE status = 'pending_review' AND created_at < ? AND ${D.cl}`,
    new Date(now - PENDING_CLAIM_WARN_HOURS * 3600_000).toISOString()
  );
  if (stale > 0) {
    out.push({ id: 'claims_stale', severity: 'warn', title: `درخواست مالکیتِ معطل‌مانده بیش از ${PENDING_CLAIM_WARN_HOURS} ساعت`, count: stale, link: '/admin/claims?stale=1' });
  }
  const stalled = count(
    `SELECT COUNT(*) AS c FROM deliveries WHERE status != 'delivered' AND updated_at < ? AND ${D.dl}`,
    new Date(now - STALLED_HOURS * 3600_000).toISOString()
  );
  if (stalled > 0) {
    out.push({ id: 'deliveries_stalled', severity: 'warn', title: `تحویل‌های بدون پیشرفت بیش از ${STALLED_HOURS} ساعت`, count: stalled, link: '/admin/deliveries?stalled=1' });
  }
  const smsFail = count(`SELECT COUNT(*) AS c FROM sms_logs WHERE status != 'sent' AND created_at >= ?`, new Date(now - DAY).toISOString());
  if (smsFail > 0) {
    out.push({ id: 'sms_failures', severity: smsFail >= 5 ? 'critical' : 'warn', title: 'خطای ارسال پیامک در ۲۴ ساعت اخیر', count: smsFail, link: '/admin/notifications' });
  }
  if (CONFIG.IS_PRODUCTION && CONFIG.SMS_PROVIDER === 'sandbox') {
    out.push({ id: 'sms_sandbox', severity: 'critical', title: 'ارائه‌دهنده‌ی پیامک روی حالت آزمایشی (sandbox) است', count: 1, link: '/admin/system' });
  }
  return out;
}

// ---------------------------------------------------------------------------
// تحلیل
// ---------------------------------------------------------------------------

export const METRIC_DEFINITIONS = [
  { key: 'signups', text: 'ثبت‌نام: تعداد حساب‌هایی که در بازه ساخته شده‌اند.' },
  { key: 'items', text: 'آگهی پیدا‌شده: تعداد آگهی‌های ثبت‌شده در بازه (شامل حذف‌شده‌ها).' },
  { key: 'alerts', text: 'هشدار گمشده: تعداد هشدارهای ثبت‌شده در بازه.' },
  { key: 'claims', text: 'ادعای مالکیت: تعداد درخواست‌های ثبت‌شده؛ «تأییدشده» یعنی وضعیت verified.' },
  { key: 'deliveries', text: 'تحویل موفق: تحویل‌هایی که زمان تحویل نهایی‌شان در بازه است.' },
  { key: 'activeUsers', text: 'کاربر فعال: کاربری که در بازه ورود کرده یا آگهی/هشدار/ادعا ثبت کرده است.' },
  { key: 'successRate', text: 'نرخ موفقیت: آگهی‌های تحویل‌شده ÷ آگهی‌های غیرحذف‌شده‌ی ثبت‌شده در بازه.' },
  { key: 'avgResolutionHours', text: 'میانگین زمان حل‌شدن: فاصله‌ی ثبت آگهی تا تحویل نهایی (ساعت)، برای تحویل‌های بازه.' },
  { key: 'lostFoundRatio', text: 'نسبت گمشده به پیدا‌شده: تعداد هشدارها ÷ تعداد آگهی‌های پیدا‌شده در بازه.' },
  { key: 'signupToAd', text: 'تبدیل ثبت‌نام به ثبت آگهی: درصد ثبت‌نام‌شده‌های بازه که تاکنون حداقل یک آگهی یا هشدار ثبت کرده‌اند.' },
  { key: 'visitors', text: 'بازدیدکننده‌ها: سامانه بازدید را ثبت نمی‌کند، پس نرخ تبدیل بازدیدکننده به ثبت‌نام قابل محاسبه نیست.' },
  { key: 'revenue', text: 'درآمد: درگاه پرداخت و تراکنشی در سامانه وجود ندارد، پس درآمدی ثبت نشده است.' },
] as const;

interface PeriodMetrics {
  signups: number;
  items: number;
  alerts: number;
  claims: number;
  claimsVerified: number;
  deliveriesCompleted: number;
  reports: number;
  activeUsers: number;
  itemsDelivered: number;
  itemsNonRemoved: number;
  avgResolutionHours: number | null;
  signupToAd: number | null;
}

function periodMetrics(fromIso: string, toIso: string, D: DemoFilter, category: string, area: string): PeriodMetrics {
  const catFi = category ? `AND category = '${category}'` : '';
  const areaFi = area ? `AND area_name = ?` : '';
  const areaParams = area ? [area] : [];
  const itemCond = `${D.fi} ${catFi} ${areaFi}`;
  const alertCond = `${D.la} ${category ? `AND category = '${category}'` : ''} ${areaFi}`;
  const itemIdsCond = `item_id IN (SELECT id FROM found_items WHERE ${itemCond})`;

  const signups = count(`SELECT COUNT(*) AS c FROM users WHERE created_at >= ? AND created_at <= ? AND ${D.u}`, fromIso, toIso);
  const items = count(`SELECT COUNT(*) AS c FROM found_items WHERE created_at >= ? AND created_at <= ? AND ${itemCond}`, fromIso, toIso, ...areaParams);
  const alerts = count(`SELECT COUNT(*) AS c FROM lost_alerts WHERE created_at >= ? AND created_at <= ? AND ${alertCond}`, fromIso, toIso, ...areaParams);
  const claims = count(
    `SELECT COUNT(*) AS c FROM ownership_claims WHERE created_at >= ? AND created_at <= ? AND ${itemIdsCond}`,
    fromIso,
    toIso,
    ...areaParams
  );
  const claimsVerified = count(
    `SELECT COUNT(*) AS c FROM ownership_claims WHERE status = 'verified' AND created_at >= ? AND created_at <= ? AND ${itemIdsCond}`,
    fromIso,
    toIso,
    ...areaParams
  );
  const deliveriesCompleted = count(
    `SELECT COUNT(*) AS c FROM deliveries WHERE delivered_at >= ? AND delivered_at <= ? AND ${itemIdsCond}`,
    fromIso,
    toIso,
    ...areaParams
  );
  const reports = count(`SELECT COUNT(*) AS c FROM reports WHERE created_at >= ? AND created_at <= ? AND ${D.rp}`, fromIso, toIso);
  const activeUsers = count(
    `SELECT COUNT(*) AS c FROM (
       SELECT user_id AS uid FROM sessions WHERE created_at >= ? AND created_at <= ?
       UNION SELECT finder_id FROM found_items WHERE created_at >= ? AND created_at <= ?
       UNION SELECT user_id FROM lost_alerts WHERE created_at >= ? AND created_at <= ?
       UNION SELECT loser_id FROM ownership_claims WHERE created_at >= ? AND created_at <= ?
     ) WHERE uid IN (SELECT id FROM users WHERE ${D.u})`,
    fromIso, toIso, fromIso, toIso, fromIso, toIso, fromIso, toIso
  );
  const itemsDelivered = count(
    `SELECT COUNT(*) AS c FROM found_items WHERE status = 'delivered' AND created_at >= ? AND created_at <= ? AND ${itemCond}`,
    fromIso, toIso, ...areaParams
  );
  const itemsNonRemoved = count(
    `SELECT COUNT(*) AS c FROM found_items WHERE status != 'removed' AND created_at >= ? AND created_at <= ? AND ${itemCond}`,
    fromIso, toIso, ...areaParams
  );
  const avg = getDb()
    .prepare(
      `SELECT AVG((julianday(d.delivered_at) - julianday(fi.created_at)) * 24) AS h
       FROM deliveries d JOIN found_items fi ON fi.id = d.item_id
       WHERE d.delivered_at >= ? AND d.delivered_at <= ? AND ${itemCond.replace(/\b(category|area_name|is_demo)\b/g, 'fi.$1')}`
    )
    .get(fromIso, toIso, ...areaParams) as unknown as { h: number | null };
  const converted = count(
    `SELECT COUNT(*) AS c FROM users u WHERE u.created_at >= ? AND u.created_at <= ? AND ${D.u.replace('is_demo', 'u.is_demo')}
       AND (EXISTS (SELECT 1 FROM found_items fi WHERE fi.finder_id = u.id) OR EXISTS (SELECT 1 FROM lost_alerts la WHERE la.user_id = u.id))`,
    fromIso, toIso
  );
  return {
    signups, items, alerts, claims, claimsVerified, deliveriesCompleted, reports, activeUsers, itemsDelivered, itemsNonRemoved,
    avgResolutionHours: avg.h === null ? null : Math.round(avg.h * 10) / 10,
    signupToAd: signups > 0 ? Math.round((converted / signups) * 1000) / 10 : null,
  };
}

export function getAnalytics(query: Record<string, unknown>) {
  const now = Date.now();
  let toMs = now;
  let fromMs = tehranMidnightUtc(now) - 29 * DAY;
  const f = typeof query.from === 'string' ? Date.parse(query.from) : NaN;
  const t = typeof query.to === 'string' ? Date.parse(query.to) : NaN;
  if (!Number.isNaN(f)) fromMs = tehranMidnightUtc(f);
  if (!Number.isNaN(t)) toMs = Math.min(now, t);
  if (fromMs >= toMs) throw new AppError(400, 'بازه‌ی زمانی معتبر نیست.', 'INVALID_RANGE');
  if (toMs - fromMs > 366 * DAY) throw new AppError(400, 'بازه‌ی زمانی نباید بیشتر از ۳۶۶ روز باشد.', 'RANGE_TOO_LONG');

  const category = (CATEGORY_IDS as readonly string[]).includes(String(query.category)) ? String(query.category) : '';
  const area = typeof query.area === 'string' ? query.area.trim().slice(0, 80) : '';
  const D = demoFilter(query.includeDemo === '1');

  const fromIso = new Date(fromMs).toISOString();
  const toIso = new Date(toMs).toISOString();
  const span = toMs - fromMs;
  const prevFromIso = new Date(fromMs - span).toISOString();
  const prevToIso = new Date(fromMs - 1).toISOString();

  const current = periodMetrics(fromIso, toIso, D, category, area);
  const compare = query.compare === '0' ? null : periodMetrics(prevFromIso, prevToIso, D, category, area);
  const dates = enumerateDays(fromMs, toMs);

  const catCond = category ? `AND category = '${category}'` : '';
  const areaCond = area ? `AND area_name = '${area.replace(/'/g, "''")}'` : '';
  const byCategory = getDb()
    .prepare(
      `SELECT category, COUNT(*) AS total, SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS delivered
       FROM found_items WHERE created_at >= ? AND created_at <= ? AND ${D.fi} ${catCond} ${areaCond}
       GROUP BY category ORDER BY total DESC`
    )
    .all(fromIso, toIso) as unknown as { category: string; total: number; delivered: number }[];
  const alertsByCategory = getDb()
    .prepare(
      `SELECT category, COUNT(*) AS total FROM lost_alerts
       WHERE created_at >= ? AND created_at <= ? AND ${D.la} ${catCond} ${areaCond} GROUP BY category`
    )
    .all(fromIso, toIso) as unknown as { category: string; total: number }[];
  const alertMap = new Map(alertsByCategory.map((a) => [a.category, a.total]));
  const topAreas = getDb()
    .prepare(
      `SELECT area_name, COUNT(*) AS c FROM found_items
       WHERE created_at >= ? AND created_at <= ? AND ${D.fi} ${catCond} ${areaCond}
       GROUP BY area_name ORDER BY c DESC LIMIT 15`
    )
    .all(fromIso, toIso) as unknown as { area_name: string; c: number }[];

  const itemCond = `${D.fi} ${catCond} ${areaCond}`;
  const alertCond = `${D.la} ${catCond} ${areaCond}`;
  return {
    range: { from: fromIso, to: toIso, previousFrom: prevFromIso, previousTo: prevToIso },
    filters: { category, area, includeDemo: query.includeDemo === '1' },
    filtersNote: 'فیلتر دسته‌بندی و منطقه روی آگهی‌ها، هشدارها، ادعاها و تحویل‌ها اعمال می‌شود؛ ثبت‌نام و گزارش‌ها از آن تأثیر نمی‌گیرند.',
    current: {
      ...current,
      successRate: current.itemsNonRemoved > 0 ? Math.round((current.itemsDelivered / current.itemsNonRemoved) * 1000) / 10 : null,
      lostFoundRatio: current.items > 0 ? Math.round((current.alerts / current.items) * 100) / 100 : null,
    },
    previous: compare,
    series: {
      dates,
      signups: series('users', 'created_at', D.u, fromIso, dates, toIso),
      items: series('found_items', 'created_at', itemCond, fromIso, dates, toIso),
      alerts: series('lost_alerts', 'created_at', alertCond, fromIso, dates, toIso),
      reports: series('reports', 'created_at', D.rp, fromIso, dates, toIso),
    },
    byCategory: byCategory.map((c) => ({
      category: c.category,
      items: c.total,
      delivered: c.delivered ?? 0,
      alerts: alertMap.get(c.category) ?? 0,
      successRate: c.total > 0 ? Math.round(((c.delivered ?? 0) / c.total) * 1000) / 10 : null,
    })),
    topAreas: topAreas.map((a) => ({ area: a.area_name, count: a.c })),
    unavailable: { visitors: true, revenue: true },
    definitions: METRIC_DEFINITIONS,
  };
}

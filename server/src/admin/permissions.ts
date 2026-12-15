/**
 * سیستم نقش‌ها و مجوزها (RBAC) پنل مدیریت.
 *
 * مجوزها رشته‌هایی به شکل «بخش.عمل» هستند. نقش‌ها مجموعه‌ی ثابتی از مجوزها را می‌دهند و
 * برای هر مدیر می‌توان مجوزهای اضافه (extra) هم داد. همه‌ی بررسی‌ها در Backend انجام می‌شود؛
 * مخفی‌کردن منو در Frontend فقط برای راحتی کاربر است و امنیت محسوب نمی‌شود.
 */
export const ALL_PERMISSIONS = [
  'dashboard.view',
  'analytics.view',
  'users.view',
  'users.view_pii', // دیدن شماره‌ی کامل موبایل (هر بار ثبت می‌شود)
  'users.manage', // مسدودسازی / رفع مسدودی
  'items.view',
  'items.moderate', // حذف، بازیابی، تمدید آگهی
  'reports.view',
  'reports.manage',
  'claims.view',
  'claims.reveal_sensitive', // دیدن پاسخ‌های ارسال‌شده‌ی ادعا (بسیار حساس)
  'deliveries.view',
  'deliveries.manage', // ثبت یادداشت/مشکل روی تحویل
  'alerts.view',
  'alerts.manage', // لغو/تمدید هشدار
  'notifications.view',
  'notifications.send', // ارسال پیام سیستمی به یک کاربر
  'notifications.broadcast', // ارسال پیام سیستمی به همه‌ی کاربران
  'export.run',
  'audit.view',
  'system.view',
  'operators.manage', // مدیریت حساب مدیران
] as const;

export type Permission = (typeof ALL_PERMISSIONS)[number];

export const ROLES = ['super_admin', 'admin', 'moderator', 'support', 'financial_manager'] as const;
export type AdminRole = (typeof ROLES)[number];

/** این مجوزها فقط به نقش super_admin تعلق دارند و از طریق extra به کسی داده نمی‌شوند */
export const SUPER_ONLY_PERMISSIONS: readonly Permission[] = ['operators.manage'];

export const ROLE_PERMISSIONS: Record<AdminRole, readonly Permission[]> = {
  super_admin: ALL_PERMISSIONS,
  admin: [
    'dashboard.view',
    'analytics.view',
    'users.view',
    'users.view_pii',
    'users.manage',
    'items.view',
    'items.moderate',
    'reports.view',
    'reports.manage',
    'claims.view',
    'deliveries.view',
    'deliveries.manage',
    'alerts.view',
    'alerts.manage',
    'notifications.view',
    'notifications.send',
    'export.run',
    'audit.view',
    'system.view',
  ],
  moderator: [
    'dashboard.view',
    'users.view',
    'items.view',
    'items.moderate',
    'reports.view',
    'reports.manage',
    'notifications.view',
  ],
  support: [
    'dashboard.view',
    'users.view',
    'items.view',
    'claims.view',
    'deliveries.view',
    'deliveries.manage',
    'alerts.view',
    'notifications.view',
    'notifications.send',
  ],
  // سیستم پرداخت در پروژه وجود ندارد؛ فعلاً فقط آمار و تحلیل را می‌بیند
  financial_manager: ['dashboard.view', 'analytics.view', 'export.run'],
};

export const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: 'مدیر اصلی',
  admin: 'مدیر',
  moderator: 'ناظر محتوا',
  support: 'پشتیبان',
  financial_manager: 'مدیر مالی',
};

export function isPermission(value: unknown): value is Permission {
  return typeof value === 'string' && (ALL_PERMISSIONS as readonly string[]).includes(value);
}

export function isRole(value: unknown): value is AdminRole {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

/** مجوزهای قابل اعطا به‌عنوان extra برای یک نقش (بدون مجوزهای فقط‌مدیر‌اصلی و بدون تکرار) */
export function sanitizeExtraPermissions(input: unknown, role: AdminRole): Permission[] {
  if (!Array.isArray(input)) return [];
  const base = new Set<Permission>(ROLE_PERMISSIONS[role]);
  const out = new Set<Permission>();
  for (const p of input) {
    if (isPermission(p) && !SUPER_ONLY_PERMISSIONS.includes(p) && !base.has(p)) out.add(p);
  }
  return [...out];
}

export function resolvePermissions(role: AdminRole, extra: readonly Permission[] = []): Set<Permission> {
  const set = new Set<Permission>(ROLE_PERMISSIONS[role]);
  if (role !== 'super_admin') {
    for (const p of extra) {
      if (!SUPER_ONLY_PERMISSIONS.includes(p)) set.add(p);
    }
  }
  return set;
}

export function parseExtraPermissions(json: string | null | undefined): Permission[] {
  if (!json) return [];
  try {
    const arr = JSON.parse(json) as unknown;
    return Array.isArray(arr) ? arr.filter(isPermission) : [];
  } catch {
    return [];
  }
}

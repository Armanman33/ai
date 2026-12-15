/** برچسب‌های فارسی برای وضعیت‌ها، دسته‌ها، نقش‌ها و عملیات */
export const CATEGORY_LABELS: Record<string, string> = {
  electronics: 'لوازم الکترونیکی',
  bag: 'کیف و کوله',
  keys: 'کلید',
  id_documents: 'مدارک شناسایی',
  bank_cards: 'کارت بانکی',
  jewelry_watch: 'جواهر و ساعت',
  clothing: 'پوشاک',
  other: 'سایر',
};

export const ITEM_STATUS_LABELS: Record<string, string> = {
  active: 'فعال',
  claimed: 'در حال تحویل',
  delivered: 'تحویل‌شده',
  expired: 'منقضی',
  removed: 'حذف‌شده',
};

export const ALERT_STATUS_LABELS: Record<string, string> = {
  active: 'فعال',
  expired: 'منقضی',
  resolved: 'حل‌شده',
};

export const CLAIM_STATUS_LABELS: Record<string, string> = {
  pending_review: 'در انتظار بررسی یابنده',
  verified: 'تأیید‌شده',
  rejected: 'ردشده',
  cancelled: 'لغو‌شده',
};

export const DELIVERY_STATUS_LABELS: Record<string, string> = {
  pending_coordination: 'در حال هماهنگی',
  courier_requested: 'پیک درخواست شد',
  handed_to_courier: 'تحویل به پیک',
  safe_point_selected: 'نقطه امن انتخاب شد',
  received_at_safe_point: 'رسیده به نقطه امن',
  delivered: 'تحویل نهایی',
};

export const DELIVERY_METHOD_LABELS: Record<string, string> = { courier: 'پیک', safe_point: 'نقطه امن' };

export const REPORT_STAGE_LABELS: Record<string, string> = {
  new: 'جدید',
  in_review: 'در حال بررسی',
  needs_info: 'نیازمند اطلاعات بیشتر',
  upheld: 'تأیید تخلف',
  dismissed: 'رد گزارش',
  closed: 'مختومه',
};

export const REPORT_REASON_LABELS: Record<string, string> = {
  fake_ad: 'آگهی جعلی',
  extortion: 'اخاذی',
  privacy_violation: 'نقض حریم خصوصی',
  unsafe_delivery: 'تحویل ناامن',
  other: 'سایر',
};

export const ROLE_LABELS: Record<string, string> = {
  super_admin: 'مدیر اصلی',
  admin: 'مدیر',
  moderator: 'ناظر محتوا',
  support: 'پشتیبان',
  financial_manager: 'مدیر مالی',
};

export const PERMISSION_LABELS: Record<string, string> = {
  'dashboard.view': 'دیدن داشبورد',
  'analytics.view': 'دیدن تحلیل‌ها',
  'users.view': 'دیدن کاربران',
  'users.view_pii': 'دیدن شماره‌ی کامل موبایل',
  'users.manage': 'مسدودسازی کاربران و یادداشت',
  'items.view': 'دیدن آگهی‌ها',
  'items.moderate': 'حذف/بازیابی/تمدید آگهی',
  'reports.view': 'دیدن گزارش‌ها',
  'reports.manage': 'رسیدگی به گزارش‌ها',
  'claims.view': 'دیدن پرونده‌های مالکیت',
  'claims.reveal_sensitive': 'دیدن پاسخ‌های ارسال‌شده‌ی مدعی (حساس)',
  'deliveries.view': 'دیدن تحویل‌ها',
  'deliveries.manage': 'ثبت یادداشت/مشکل روی تحویل',
  'alerts.view': 'دیدن هشدارها',
  'alerts.manage': 'لغو/تمدید هشدار',
  'notifications.view': 'دیدن اعلان‌ها',
  'notifications.send': 'ارسال پیام به یک کاربر',
  'notifications.broadcast': 'ارسال پیام همگانی',
  'export.run': 'دریافت خروجی CSV',
  'audit.view': 'دیدن گزارش فعالیت‌ها',
  'system.view': 'دیدن وضعیت سامانه',
  'operators.manage': 'مدیریت مدیران',
};

export const ACTION_LABELS: Record<string, string> = {
  'auth.login': 'ورود به پنل',
  'auth.login_failed': 'ورود ناموفق',
  'auth.logout': 'خروج از پنل',
  'auth.reauth': 'تأیید مجدد رمز',
  'auth.reauth_failed': 'تأیید مجدد ناموفق',
  'auth.password_changed': 'تغییر رمز عبور',
  'auth.session_revoked': 'بستن یک نشست',
  'auth.sessions_revoked_others': 'بستن سایر نشست‌ها',
  'access.denied': 'دسترسی غیرمجاز',
  'user.suspended': 'مسدودسازی کاربر',
  'user.unsuspended': 'رفع مسدودی کاربر',
  'user.phone_revealed': 'نمایش شماره‌ی کامل کاربر',
  'item.removed': 'حذف آگهی',
  'item.restored': 'بازیابی آگهی',
  'item.extended': 'تمدید آگهی',
  'item.bulk_remove': 'حذف گروهی آگهی‌ها',
  'item.bulk_extend': 'تمدید گروهی آگهی‌ها',
  'report.assigned': 'ارجاع گزارش',
  'report.review_started': 'شروع بررسی گزارش',
  'report.needs_info': 'درخواست اطلاعات بیشتر',
  'report.resolved': 'نتیجه‌گیری گزارش',
  'claim.answers_revealed': 'مشاهده‌ی پاسخ‌های مدعی',
  'alert.cancelled': 'لغو هشدار',
  'alert.extended': 'تمدید هشدار',
  'note.added': 'ثبت یادداشت',
  'note.issue_added': 'ثبت مشکل',
  'notification.sent': 'ارسال پیام به کاربر',
  'notification.broadcast': 'ارسال پیام همگانی',
  'export.csv': 'خروجی CSV',
  'operator.created': 'ساخت حساب مدیر',
  'operator.updated': 'ویرایش حساب مدیر',
  'operator.password_reset': 'بازنشانی رمز مدیر',
  'operator.sessions_revoked': 'بستن نشست‌های مدیر',
  'operator.created_by_cli': 'ساخت حساب مدیر (سرور)',
  'operator.password_reset_by_cli': 'بازنشانی رمز (سرور)',
  'operator.unlocked_by_cli': 'رفع قفل حساب (سرور)',
};

export const NOTIFICATION_TYPE_LABELS: Record<string, string> = {
  similar_item_found: 'تطبیق هشدار با آگهی',
  finder_replied: 'پاسخ یابنده',
  ownership_verified: 'تأیید مالکیت',
  delivery_status_changed: 'تغییر وضعیت تحویل',
  alert_expiring_soon: 'نزدیک انقضای هشدار',
  alert_expired: 'انقضای هشدار',
  claim_received: 'دریافت درخواست مالکیت',
  claimant_verified: 'تأیید مدعی',
  new_message: 'پیام جدید',
  courier_requested: 'درخواست پیک',
  delivery_confirmed: 'تأیید تحویل',
  item_expiring_soon: 'نزدیک انقضای آگهی',
  item_expired: 'انقضای آگهی',
  moderation_notice: 'اعلان مدیریت (حذف/بازیابی)',
  system_message: 'پیام سیستمی',
};

export const ENTITY_LABELS: Record<string, string> = {
  user: 'کاربر',
  item: 'آگهی',
  alert: 'هشدار',
  claim: 'پرونده مالکیت',
  delivery: 'تحویل',
  report: 'گزارش',
  admin: 'مدیر',
};

export const KIND_LABELS: Record<string, string> = {
  user_signup: 'ثبت‌نام کاربر',
  item_created: 'ثبت آگهی',
  alert_created: 'ثبت هشدار',
  claim_submitted: 'درخواست مالکیت',
  report_created: 'گزارش تخلف',
  delivery_completed: 'تحویل موفق',
  item_removed: 'حذف آگهی',
};

export const label = (map: Record<string, string>, key: string | null | undefined): string => (key ? (map[key] ?? key) : '—');

import type { DatabaseSync } from 'node:sqlite';

/**
 * سیستم Migration سبک و بدون تخریب داده.
 *
 * - schema.sql همان جدول‌های قدیمی را (با CREATE TABLE IF NOT EXISTS) می‌سازد و دست‌نخورده می‌ماند.
 * - هر تغییر بعدی (ستون جدید، جدول جدید) در این‌جا به‌صورت یک مرحله‌ی شماره‌دار نوشته می‌شود.
 * - هر مرحله فقط یک‌بار اجرا می‌شود و شناسه‌اش در جدول schema_migrations ثبت می‌شود.
 * - هر مرحله داخل یک تراکنش است: یا کامل اجرا می‌شود یا هیچ تغییری نمی‌ماند.
 */
export interface Migration {
  id: string;
  description: string;
  up: (db: DatabaseSync) => void;
}

export function hasColumn(db: DatabaseSync, table: string, column: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as unknown as { name: string }[];
  return rows.some((r) => r.name === column);
}

/** اضافه کردن ستون فقط وقتی وجود ندارد (SQLite از ADD COLUMN IF NOT EXISTS پشتیبانی نمی‌کند). */
export function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string): void {
  if (!hasColumn(db, table, column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export const MIGRATIONS: Migration[] = [
  {
    id: '001_admin_panel',
    description: 'پنل مدیریت: حساب مدیران، نشست‌ها، Audit Log، یادداشت‌ها و ستون‌های مدیریتی کاربران/گزارش‌ها',
    up: (db) => {
      // --- ستون‌های جدید روی جدول‌های موجود (همه nullable یا دارای مقدار پیش‌فرض؛ داده‌ی قبلی سالم می‌ماند)
      ensureColumn(db, 'users', 'suspension_reason', 'TEXT');
      ensureColumn(db, 'users', 'suspended_at', 'TEXT');
      ensureColumn(db, 'users', 'suspended_by', 'TEXT');

      // وضعیت‌های اصلی گزارش (open/reviewed/resolved) دست‌نخورده می‌مانند؛ جزئیات بیشتر در ستون‌های زیر
      ensureColumn(db, 'reports', 'resolution', 'TEXT');
      ensureColumn(db, 'reports', 'needs_info', 'INTEGER NOT NULL DEFAULT 0');
      ensureColumn(db, 'reports', 'assigned_admin_id', 'TEXT');
      ensureColumn(db, 'reports', 'reviewed_at', 'TEXT');
      ensureColumn(db, 'reports', 'updated_at', 'TEXT');

      db.exec(`
        CREATE TABLE IF NOT EXISTS admins (
          id TEXT PRIMARY KEY,
          username TEXT NOT NULL UNIQUE COLLATE NOCASE,
          display_name TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL CHECK(role IN ('super_admin', 'admin', 'moderator', 'support', 'financial_manager')),
          extra_permissions_json TEXT NOT NULL DEFAULT '[]',
          is_active INTEGER NOT NULL DEFAULT 1,
          must_change_password INTEGER NOT NULL DEFAULT 0,
          failed_logins INTEGER NOT NULL DEFAULT 0,
          locked_until TEXT,
          last_login_at TEXT,
          disabled_reason TEXT,
          created_by TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS admin_sessions (
          token_hash TEXT PRIMARY KEY,
          admin_id TEXT NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
          created_at TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          last_seen_at TEXT NOT NULL,
          reauth_until TEXT,
          ip TEXT,
          user_agent TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_admin_sessions_admin ON admin_sessions(admin_id);

        CREATE TABLE IF NOT EXISTS admin_audit_log (
          id TEXT PRIMARY KEY,
          admin_id TEXT,
          admin_username TEXT,
          action TEXT NOT NULL,
          entity_type TEXT,
          entity_id TEXT,
          result TEXT NOT NULL CHECK(result IN ('success', 'denied', 'failed')),
          details_json TEXT NOT NULL DEFAULT '{}',
          ip TEXT,
          user_agent TEXT,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_log(created_at);
        CREATE INDEX IF NOT EXISTS idx_admin_audit_entity ON admin_audit_log(entity_type, entity_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_admin_audit_admin ON admin_audit_log(admin_id, created_at);

        -- Audit Log فقط‌افزودنی است: حتی با دسترسی مستقیم به SQL از طریق برنامه نمی‌توان رکورد را ویرایش یا حذف کرد
        CREATE TRIGGER IF NOT EXISTS admin_audit_no_update
          BEFORE UPDATE ON admin_audit_log
          BEGIN SELECT RAISE(ABORT, 'admin_audit_log is append-only'); END;
        CREATE TRIGGER IF NOT EXISTS admin_audit_no_delete
          BEFORE DELETE ON admin_audit_log
          BEGIN SELECT RAISE(ABORT, 'admin_audit_log is append-only'); END;

        CREATE TABLE IF NOT EXISTS admin_notes (
          id TEXT PRIMARY KEY,
          entity_type TEXT NOT NULL CHECK(entity_type IN ('user', 'item', 'report', 'claim', 'delivery', 'alert')),
          entity_id TEXT NOT NULL,
          kind TEXT NOT NULL DEFAULT 'note' CHECK(kind IN ('note', 'issue')),
          admin_id TEXT NOT NULL,
          admin_username TEXT NOT NULL,
          body TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_admin_notes_entity ON admin_notes(entity_type, entity_id, created_at);
      `);
    },
  },
];

export function runMigrations(db: DatabaseSync): string[] {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      description TEXT NOT NULL DEFAULT '',
      applied_at TEXT NOT NULL
    );
  `);
  const applied = new Set(
    (db.prepare(`SELECT id FROM schema_migrations`).all() as unknown as { id: string }[]).map((r) => r.id)
  );
  const ran: string[] = [];
  for (const m of MIGRATIONS) {
    if (applied.has(m.id)) continue;
    db.exec('BEGIN IMMEDIATE');
    try {
      m.up(db);
      db.prepare(`INSERT INTO schema_migrations (id, description, applied_at) VALUES (?, ?, ?)`).run(
        m.id,
        m.description,
        new Date().toISOString()
      );
      db.exec('COMMIT');
      ran.push(m.id);
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      throw err;
    }
  }
  return ran;
}

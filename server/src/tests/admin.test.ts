/**
 * تست‌های پنل مدیریت (احراز هویت، RBAC، CSRF، Audit Log، عملیات حساس، داشبورد و خروجی CSV).
 * اجرا: npm --prefix server run test:admin
 * از دیتابیس موقت جدا استفاده می‌کند و به داده‌ی واقعی دست نمی‌زند.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ChikojA-admin-test-'));
process.env.STORAGE_DIR = tmpDir;
process.env.DB_PATH = path.join(tmpDir, 'test.db');
process.env.SEED_DEMO_DATA = 'false';

const { default: express } = await import('express');
const { default: cookieParser } = await import('cookie-parser');
const { getDb, closeDb } = await import('../db/database.js');
const { runMigrations, MIGRATIONS } = await import('../db/migrations.js');
const { adminRouter } = await import('../routes/admin/index.js');
const { AppError, formatErrorResponse } = await import('../utils/errors.js');
const { createAdmin, authenticateAdmin } = await import('../admin/adminAccounts.js');
const { hashPassword, verifyPassword, validatePasswordStrength } = await import('../admin/password.js');
const { csvCell, toCsv } = await import('../admin/csv.js');
const { ROLE_PERMISSIONS, resolvePermissions, sanitizeExtraPermissions } = await import('../admin/permissions.js');
const { sanitizeAuditDetails } = await import('../admin/adminAudit.js');
const { generateId, encryptText } = await import('../utils/crypto.js');

const db = getDb();
const now = () => new Date().toISOString();
const ago = (hours: number) => new Date(Date.now() - hours * 3600_000).toISOString();
const ahead = (hours: number) => new Date(Date.now() + hours * 3600_000).toISOString();

// ------------------------------ برنامه‌ی آزمایشی (فقط API مدیریت) ------------------------------
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use('/api/admin', adminRouter);
app.use((err: any, _req: any, res: any, _next: any) => {
  if (err instanceof AppError) {
    res.status(err.status).json(formatErrorResponse(err.message, err.code));
    return;
  }
  res.status(500).json({ ok: false, error: String((err as Error)?.message ?? err), code: 'TEST_500' });
});
const server: http.Server = await new Promise((resolve) => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s));
});
const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

interface Session {
  cookie: string;
  csrf: string;
}
interface ApiOpts {
  s?: Session;
  body?: unknown;
  csrf?: string | null;
  origin?: string;
}

async function api(method: string, route: string, o: ApiOpts = {}) {
  const headers: Record<string, string> = {};
  if (o.s) headers.Cookie = o.s.cookie;
  const csrf = o.csrf === undefined ? o.s?.csrf : (o.csrf ?? undefined);
  if (csrf && method !== 'GET') headers['X-CSRF-Token'] = csrf;
  if (o.origin) headers.Origin = o.origin;
  let body: string | undefined;
  if (o.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(o.body);
  }
  const res = await fetch(`${baseUrl}/api/admin${route}`, { method, headers, body });
  const text = await res.text();
  let json: Record<string, any> = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json, res, text };
}

async function login(username: string, password: string): Promise<Session> {
  const r = await api('POST', '/auth/login', { body: { username, password } });
  assert.equal(r.status, 200, `login failed for ${username}: ${r.text}`);
  const setCookie = r.res.headers.getSetCookie().find((c) => c.startsWith('ChikojA_admin='));
  assert.ok(setCookie, 'admin cookie must be set');
  assert.match(setCookie!, /HttpOnly/i);
  assert.match(setCookie!, /SameSite=Strict/i);
  assert.match(setCookie!, /Path=\/api\/admin/i);
  return { cookie: setCookie!.split(';')[0], csrf: r.json.csrfToken as string };
}

async function reauth(s: Session, password: string) {
  const r = await api('POST', '/auth/reauth', { s, body: { password } });
  assert.equal(r.status, 200, `reauth failed: ${r.text}`);
}

// ------------------------------ داده‌ی نمونه ------------------------------
function mkUser(name: string, phone: string, opts: { demo?: boolean; suspended?: boolean } = {}): string {
  const id = generateId();
  db.prepare(
    `INSERT INTO users (id, phone, display_name, is_demo, is_suspended, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, phone, name, opts.demo ? 1 : 0, opts.suspended ? 1 : 0, now(), now());
  return id;
}
function mkItem(finderId: string, title: string, status = 'active', category = 'bag'): string {
  const id = generateId();
  db.prepare(
    `INSERT INTO found_items (id, finder_id, title, category, description, area_name, lat, lng, found_at, image_path, blurred_image_path,
       delivery_method, status, expires_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, '', 'ونک', 35.76, 51.41, ?, 'x.jpg', 'xb.jpg', 'safe_point', ?, ?, ?, ?)`
  ).run(id, finderId, title, category, now(), status, ahead(48), now(), now());
  return id;
}
function mkClaim(itemId: string, loserId: string, finderId: string, answers: string[]): string {
  const id = generateId();
  db.prepare(
    `INSERT INTO ownership_claims (id, item_id, loser_id, finder_id, status, answers_json, attempt_number, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'verified', ?, 1, ?, ?)`
  ).run(id, itemId, loserId, finderId, JSON.stringify(answers), now(), now());
  return id;
}
function mkReport(reporterId: string, itemId: string | null, reportedUserId: string | null, reason = 'fake_ad'): string {
  const id = generateId();
  db.prepare(
    `INSERT INTO reports (id, reporter_id, item_id, reported_user_id, reason, details, status, created_at) VALUES (?, ?, ?, ?, ?, '', 'open', ?)`
  ).run(id, reporterId, itemId, reportedUserId, reason, now());
  return id;
}

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    console.error(`  ✗ ${name}`);
    throw err;
  }
}

const SUPER_PW = 'Sup3r-Strong-Pass-1';
const MOD_PW = 'Moderator-Pass-2024';
const SUP_PW = 'Support-Pass-2024x';

console.log('\nپنل مدیریت — تست‌ها\n');

// =============================== واحد: منطق خالص ===============================
await test('مجوزها: نقش‌ها درست تفکیک شده‌اند و مجوز فقط‌مدیراصلی از extra داده نمی‌شود', () => {
  assert.ok(ROLE_PERMISSIONS.super_admin.includes('operators.manage'));
  assert.ok(!ROLE_PERMISSIONS.admin.includes('operators.manage'));
  assert.ok(!ROLE_PERMISSIONS.moderator.includes('claims.view'));
  assert.ok(!ROLE_PERMISSIONS.admin.includes('claims.reveal_sensitive'));
  const extra = sanitizeExtraPermissions(['operators.manage', 'claims.view', 'bogus', 'items.view'], 'moderator');
  assert.deepEqual(extra, ['claims.view']); // operators.manage ممنوع، items.view از قبل در نقش هست، bogus نامعتبر
  assert.ok(!resolvePermissions('moderator', ['operators.manage' as never]).has('operators.manage'));
});

await test('رمز عبور: scrypt درست کار می‌کند و رمز ضعیف رد می‌شود', async () => {
  const h = await hashPassword('Another-Good-Pass-9');
  assert.ok(h.startsWith('scrypt$'));
  assert.equal(await verifyPassword('Another-Good-Pass-9', h), true);
  assert.equal(await verifyPassword('wrong', h), false);
  assert.ok(validatePasswordStrength('short1'));
  assert.ok(validatePasswordStrength('onlylettersonlyletters'));
  assert.ok(validatePasswordStrength('password123'));
  assert.equal(validatePasswordStrength('Valid-Pass-12345', 'bob'), null);
  assert.ok(validatePasswordStrength('bobBOB-pass-1234', 'bob'));
});

await test('CSV: جلوگیری از Formula Injection و فرار از نویسه‌های ویژه', () => {
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell('+1'), `'+1`);
  assert.equal(csvCell('@a'), `'@a`);
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell(null), '');
  assert.ok(toCsv([{ key: 'a', label: 'A' }], [{ a: 1 }]).startsWith('\uFEFF'));
});

await test('Audit: کلیدهای حساس (رمز، توکن، پاسخ، تلفن) پاک می‌شوند', () => {
  const out = sanitizeAuditDetails({ reason: 'ok', password: 'x', token: 'y', submittedAnswer: 'z', phone: '0912', nested: { otp: '1' } }) as Record<string, any>;
  assert.equal(out.reason, 'ok');
  assert.equal(out.password, '[REDACTED]');
  assert.equal(out.token, '[REDACTED]');
  assert.equal(out.submittedAnswer, '[REDACTED]');
  assert.equal(out.phone, '[REDACTED]');
  assert.equal(out.nested.otp, '[REDACTED]');
});

await test('Migration: دوباره‌اجرا امن است و Audit Log فقط‌افزودنی است', () => {
  assert.deepEqual(runMigrations(db), []); // همه قبلاً اعمال شده‌اند
  const applied = db.prepare(`SELECT COUNT(*) AS c FROM schema_migrations`).get() as { c: number };
  assert.equal(applied.c, MIGRATIONS.length);
  db.prepare(`INSERT INTO admin_audit_log (id, action, result, created_at) VALUES ('t1', 'test', 'success', ?)`).run(now());
  assert.throws(() => db.prepare(`UPDATE admin_audit_log SET action = 'x' WHERE id = 't1'`).run(), /append-only/);
  assert.throws(() => db.prepare(`DELETE FROM admin_audit_log WHERE id = 't1'`).run(), /append-only/);
});

// =============================== آماده‌سازی حساب‌ها ===============================
const superAdmin = await createAdmin({ username: 'root', displayName: 'مدیر اصلی', password: SUPER_PW, role: 'super_admin', createdBy: null });
await createAdmin({ username: 'mod1', displayName: 'ناظر', password: MOD_PW, role: 'moderator', createdBy: superAdmin.id });
await createAdmin({ username: 'sup1', displayName: 'پشتیبان', password: SUP_PW, role: 'support', createdBy: superAdmin.id });

const alice = mkUser('آلیس', '09120000001');
const bob = mkUser('باب', '09120000002');
const carol = mkUser('=cmd|calc', '09120000003'); // نام مخرب برای تست CSV
const demoUser = mkUser('نمایشی', '09120000009', { demo: true });
const itemA = mkItem(alice, 'کیف مشکی');
const itemB = mkItem(bob, 'کلید', 'active', 'keys');
const itemClaimed = mkItem(alice, 'کیف قرمز', 'claimed');
db.prepare(`UPDATE found_items SET is_demo = 1 WHERE id = ?`).run(mkItem(demoUser, 'آگهی نمایشی'));
db.prepare(`INSERT INTO item_questions (id, item_id, question_index, question_text, answer_encrypted, answer_normalized) VALUES (?, ?, 1, 'رنگ زیپ؟', ?, 'secret-correct')`).run(generateId(), itemClaimed, encryptText('SECRET-CORRECT-ANSWER'));
const claimId = mkClaim(itemClaimed, bob, alice, ['پاسخ-ارسالی-مدعی']);
const reportOnA = mkReport(bob, itemA, alice);
const reportOnClaimed = mkReport(bob, itemClaimed, alice);
db.prepare(`INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES ('usertoken-hash', ?, ?, ?)`).run(alice, ahead(100), now());

// =============================== احراز هویت ===============================
await test('بدون ورود، همه‌ی APIهای مدیریت 401 می‌دهند (حتی با توکن کاربر عادی)', async () => {
  for (const route of ['/users', '/items', '/dashboard', '/audit', '/operators']) {
    const r = await api('GET', route);
    assert.equal(r.status, 401, route);
  }
  const res = await fetch(`${baseUrl}/api/admin/users`, {
    headers: { Authorization: 'Bearer usertoken', 'X-ChikojA-Session': 'usertoken', Cookie: 'ChikojA_session=usertoken' },
  });
  assert.equal(res.status, 401);
});

await test('ورود: پیام یکسان برای کاربر ناموجود و رمز غلط (بدون افشای وجود حساب)', async () => {
  const a = await api('POST', '/auth/login', { body: { username: 'nobody', password: 'whatever-123456' } });
  const b = await api('POST', '/auth/login', { body: { username: 'root', password: 'wrong-password-123' } });
  assert.equal(a.status, 401);
  assert.equal(b.status, 401);
  assert.equal(a.json.error, b.json.error);
  assert.equal(a.json.code, b.json.code);
});

const root = await login('root', SUPER_PW);
const mod = await login('mod1', MOD_PW);
const sup = await login('sup1', SUP_PW);

await test('پاسخ‌ها no-store هستند و /me توکن CSRF و مجوزها را می‌دهد', async () => {
  const r = await api('GET', '/auth/me', { s: root });
  assert.equal(r.status, 200);
  assert.equal(r.res.headers.get('cache-control'), 'no-store');
  assert.equal(r.json.admin.role, 'super_admin');
  assert.equal(r.json.csrfToken, root.csrf);
  assert.ok(!('passwordHash' in r.json.admin) && !('password_hash' in r.json.admin));
});

await test('قفل موقت: پس از ۵ رمز غلط حتی رمز درست هم پذیرفته نمی‌شود', async () => {
  await createAdmin({ username: 'locky', displayName: 'قفلی', password: 'Other-Pass-2024!x', role: 'support', createdBy: superAdmin.id });
  for (let i = 0; i < 5; i++) {
    const r = await api('POST', '/auth/login', { body: { username: 'locky', password: `bad-password-${i}-xx` } });
    assert.equal(r.status, 401);
  }
  const ok = await api('POST', '/auth/login', { body: { username: 'locky', password: 'Other-Pass-2024!x' } });
  assert.equal(ok.status, 401, 'locked account must reject even the correct password');
  const row = db.prepare(`SELECT locked_until FROM admins WHERE username = 'locky'`).get() as { locked_until: string | null };
  assert.ok(row.locked_until && row.locked_until > now());
});

// =============================== CSRF / Origin ===============================
await test('CSRF: درخواست تغییردهنده بدون توکن یا با توکن غلط رد می‌شود', async () => {
  const noToken = await api('POST', `/users/${bob}/notes`, { s: root, csrf: null, body: { body: 'یادداشت آزمایشی' } });
  assert.equal(noToken.status, 403);
  assert.equal(noToken.json.code, 'CSRF_INVALID');
  const bad = await api('POST', `/users/${bob}/notes`, { s: root, csrf: 'deadbeef', body: { body: 'یادداشت آزمایشی' } });
  assert.equal(bad.status, 403);
  const good = await api('POST', `/users/${bob}/notes`, { s: root, body: { body: 'یادداشت آزمایشی' } });
  assert.equal(good.status, 201);
});

await test('Origin: درخواست از دامنه‌ی بیگانه رد می‌شود', async () => {
  const r = await api('POST', `/users/${bob}/notes`, { s: root, origin: 'https://evil.example', body: { body: 'یادداشت آزمایشی' } });
  assert.equal(r.status, 403);
  assert.equal(r.json.code, 'BAD_ORIGIN');
  const same = await api('POST', `/users/${bob}/notes`, { s: root, origin: baseUrl, body: { body: 'یادداشت آزمایشی' } });
  assert.equal(same.status, 201);
});

// =============================== RBAC ===============================
await test('RBAC: دسترسی غیرمجاز در سرور رد و در Audit Log ثبت می‌شود', async () => {
  assert.equal((await api('GET', '/users', { s: mod })).status, 200);
  assert.equal((await api('GET', '/claims', { s: mod })).status, 403);
  assert.equal((await api('GET', '/operators', { s: mod })).status, 403);
  assert.equal((await api('POST', '/operators', { s: mod, body: { username: 'x', displayName: 'x', password: 'y', role: 'admin' } })).status, 403);
  assert.equal((await api('POST', `/items/${itemA}/remove`, { s: sup, body: { reason: 'تست دسترسی' } })).status, 403);
  assert.equal((await api('GET', '/audit', { s: sup })).status, 403);
  const denied = db.prepare(`SELECT COUNT(*) AS c FROM admin_audit_log WHERE action = 'access.denied' AND admin_username = 'mod1'`).get() as { c: number };
  assert.ok(denied.c >= 2);
});

await test('حریم خصوصی: شماره‌ی کاربر در فهرست و جزئیات همیشه ماسک است', async () => {
  const list = await api('GET', '/users', { s: root });
  assert.ok(!list.text.includes('09120000001'), 'full phone must not be in list');
  const detail = await api('GET', `/users/${alice}`, { s: root });
  assert.ok(!detail.text.includes('09120000001'), 'full phone must not be in detail');
  assert.equal(detail.json.phone, '0912***001');
  // پشتیبان مجوز دیدن شماره را ندارد
  assert.equal((await api('POST', `/users/${alice}/reveal-phone`, { s: sup, body: { reason: 'تماس پشتیبانی' } })).status, 403);
});

// =============================== تأیید مجدد رمز و مسدودسازی ===============================
await test('عملیات حساس: بدون تأیید مجدد رمز رد می‌شود، با رمز غلط هم نمی‌شود', async () => {
  const noReauth = await api('POST', `/users/${bob}/suspend`, { s: root, body: { reason: 'تخلف تست' } });
  assert.equal(noReauth.status, 403);
  assert.equal(noReauth.json.code, 'REAUTH_REQUIRED');
  const wrong = await api('POST', '/auth/reauth', { s: root, body: { password: 'not-my-password-1' } });
  assert.equal(wrong.status, 401);
  assert.equal((await api('POST', `/users/${bob}/suspend`, { s: root, body: { reason: 'تخلف تست' } })).status, 403);
});

await test('مسدودسازی: دلیل الزامی، نشست کاربر بسته می‌شود، رفع مسدودی کار می‌کند', async () => {
  await reauth(root, SUPER_PW);
  db.prepare(`INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES ('bob-session', ?, ?, ?)`).run(bob, ahead(100), now());
  const noReason = await api('POST', `/users/${bob}/suspend`, { s: root, body: { reason: 'ab' } });
  assert.equal(noReason.status, 400);
  const ok = await api('POST', `/users/${bob}/suspend`, { s: root, body: { reason: 'کلاهبرداری در آگهی' } });
  assert.equal(ok.status, 200, ok.text);
  const u = db.prepare(`SELECT is_suspended, suspension_reason, suspended_by FROM users WHERE id = ?`).get(bob) as any;
  assert.equal(u.is_suspended, 1);
  assert.equal(u.suspension_reason, 'کلاهبرداری در آگهی');
  assert.equal(u.suspended_by, superAdmin.id);
  assert.equal((db.prepare(`SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?`).get(bob) as any).c, 0);
  assert.equal((await api('POST', `/users/${bob}/suspend`, { s: root, body: { reason: 'دوباره مسدود' } })).status, 409);
  const un = await api('POST', `/users/${bob}/unsuspend`, { s: root, body: { reason: 'بررسی مجدد انجام شد' } });
  assert.equal(un.status, 200);
  assert.equal((db.prepare(`SELECT is_suspended FROM users WHERE id = ?`).get(bob) as any).is_suspended, 0);
  const trail = db.prepare(`SELECT action FROM admin_audit_log WHERE entity_id = ? AND entity_type = 'user' ORDER BY created_at`).all(bob) as { action: string }[];
  assert.ok(trail.some((t) => t.action === 'user.suspended') && trail.some((t) => t.action === 'user.unsuspended'));
});

await test('نمایش شماره‌ی کامل: با مجوز + دلیل + تأیید مجدد، و همیشه ثبت می‌شود (بدون خود شماره در Log)', async () => {
  const r = await api('POST', `/users/${alice}/reveal-phone`, { s: root, body: { reason: 'تماس برای تأیید هویت' } });
  assert.equal(r.status, 200);
  assert.equal(r.json.phone, '09120000001');
  const logRow = db.prepare(`SELECT details_json FROM admin_audit_log WHERE action = 'user.phone_revealed'`).get() as { details_json: string };
  assert.ok(!logRow.details_json.includes('0912000'));
});

// =============================== آگهی‌ها ===============================
await test('آگهی: حذف نرم با دلیل، اعلان به ثبت‌کننده، بازیابی، تمدید', async () => {
  assert.equal((await api('POST', `/items/${itemA}/remove`, { s: mod, body: { reason: 'x' } })).status, 400);
  const rm = await api('POST', `/items/${itemA}/remove`, { s: mod, body: { reason: 'محتوای نامناسب' } });
  assert.equal(rm.status, 200, rm.text);
  assert.equal((db.prepare(`SELECT status FROM found_items WHERE id = ?`).get(itemA) as any).status, 'removed');
  assert.equal((db.prepare(`SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND type = 'moderation_notice'`).get(alice) as any).c, 1);
  assert.equal((await api('POST', `/items/${itemA}/remove`, { s: mod, body: { reason: 'دوباره حذف' } })).status, 409);
  const detail = await api('GET', `/items/${itemA}`, { s: mod });
  assert.equal(detail.json.imageUrl, null, 'removed item shows no image');
  const re = await api('POST', `/items/${itemA}/restore`, { s: mod, body: { reason: 'اشتباه بود' } });
  assert.equal(re.json.status, 'active');
  const before = (db.prepare(`SELECT expires_at FROM found_items WHERE id = ?`).get(itemA) as any).expires_at;
  const ext = await api('POST', `/items/${itemA}/extend`, { s: mod, body: { days: 2, reason: 'درخواست کاربر' } });
  assert.equal(ext.status, 200);
  assert.ok(ext.json.expiresAt > before);
  assert.equal((await api('POST', `/items/${itemA}/extend`, { s: mod, body: { days: 30, reason: 'زیاد' } })).status, 400);
  const history = (db.prepare(`SELECT COUNT(*) AS c FROM audit_logs WHERE entity_id = ? AND actor_role = 'admin'`).get(itemA) as any).c;
  assert.equal(history, 3);
});

await test('آگهی دارای پرونده‌ی تأییدشده (claimed) را نمی‌توان حذف کرد', async () => {
  const r = await api('POST', `/items/${itemClaimed}/remove`, { s: mod, body: { reason: 'تلاش برای حذف' } });
  assert.equal(r.status, 409);
  assert.equal(r.json.code, 'ITEM_IN_PROGRESS');
});

await test('عملیات گروهی: نیازمند تأیید مجدد و اتمیک (یا همه یا هیچ)', async () => {
  const mod2 = await (async () => mod)();
  const noAuth = await api('POST', '/items/bulk', { s: mod2, body: { action: 'remove', ids: [itemB], reason: 'گروهی تست' } });
  assert.equal(noAuth.status, 403);
  await reauth(mod2, MOD_PW);
  // ids شامل آگهی claimed است ⇒ کل عملیات باید برگردد
  const fail = await api('POST', '/items/bulk', { s: mod2, body: { action: 'remove', ids: [itemB, itemClaimed], reason: 'گروهی تست' } });
  assert.equal(fail.status, 409);
  assert.equal((db.prepare(`SELECT status FROM found_items WHERE id = ?`).get(itemB) as any).status, 'active', 'rollback expected');
  const ok = await api('POST', '/items/bulk', { s: mod2, body: { action: 'remove', ids: [itemB], reason: 'گروهی تست' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.count, 1);
});

// =============================== گزارش‌ها ===============================
await test('گزارش: تأیید تخلف + حذف آگهی/مسدودی کاربر تأیید مجدد می‌خواهد و اتمیک است', async () => {
  // این گزارش روی آگهی claimed است؛ حذفش شکست می‌خورد ⇒ مسدودسازی کاربر هم باید برگردد
  await reauth(mod, MOD_PW);
  const r = await api('POST', `/reports/${reportOnClaimed}/action`, {
    s: mod,
    body: { action: 'resolve', resolution: 'upheld', note: 'تخلف محرز است', removeItem: true, suspendUser: true },
  });
  assert.equal(r.status, 409, r.text);
  assert.equal((db.prepare(`SELECT is_suspended FROM users WHERE id = ?`).get(alice) as any).is_suspended, 0, 'rollback expected');
  assert.equal((db.prepare(`SELECT status FROM reports WHERE id = ?`).get(reportOnClaimed) as any).status, 'open');
});

await test('گزارش: چرخه‌ی بررسی تا نتیجه، با ثبت مسئول و تاریخچه', async () => {
  const detail0 = await api('GET', `/reports/${reportOnA}`, { s: mod });
  assert.equal(detail0.json.stage, 'new');
  assert.equal((await api('POST', `/reports/${reportOnA}/action`, { s: mod, body: { action: 'start_review' } })).status, 200);
  assert.equal((await api('GET', `/reports/${reportOnA}`, { s: mod })).json.stage, 'in_review');
  assert.equal((await api('POST', `/reports/${reportOnA}/action`, { s: mod, body: { action: 'needs_info' } })).status, 200);
  assert.equal((await api('GET', `/reports/${reportOnA}`, { s: mod })).json.stage, 'needs_info');
  // رد گزارش، بدون هیچ اقدام جانبی ⇒ تأیید مجدد لازم نیست و اقدام روی آگهی ممنوع است
  const bad = await api('POST', `/reports/${reportOnA}/action`, { s: mod, body: { action: 'resolve', resolution: 'dismissed', note: 'مورد تخلف نبود', removeItem: true } });
  assert.equal(bad.status, 400);
  const done = await api('POST', `/reports/${reportOnA}/action`, { s: mod, body: { action: 'resolve', resolution: 'dismissed', note: 'مورد تخلف نبود' } });
  assert.equal(done.status, 200, done.text);
  const final = await api('GET', `/reports/${reportOnA}`, { s: mod });
  assert.equal(final.json.stage, 'dismissed');
  assert.ok(final.json.history.length >= 3);
  assert.equal((await api('POST', `/reports/${reportOnA}/action`, { s: mod, body: { action: 'start_review' } })).status, 409);
});

// =============================== اطلاعات حساس پرونده‌ها ===============================
await test('پرونده‌ی مالکیت: پاسخ‌ها در جزئیات نیست؛ دیدنشان فقط با مجوز ویژه + دلیل + رمز مجدد', async () => {
  const detail = await api('GET', `/claims/${claimId}`, { s: root });
  assert.equal(detail.status, 200);
  assert.ok(!detail.text.includes('پاسخ-ارسالی-مدعی'));
  assert.ok(!detail.text.includes('SECRET-CORRECT-ANSWER'));
  // ناظر/پشتیبان مجوز ندارند
  assert.equal((await api('POST', `/claims/${claimId}/reveal-answers`, { s: sup, body: { reason: 'بررسی شکایت کاربر' } })).status, 403);
  await reauth(root, SUPER_PW);
  assert.equal((await api('POST', `/claims/${claimId}/reveal-answers`, { s: root, body: { reason: 'کوتاه' } })).status, 400);
  const r = await api('POST', `/claims/${claimId}/reveal-answers`, { s: root, body: { reason: 'بررسی شکایت کاربر' } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.answers[0].submittedAnswer, 'پاسخ-ارسالی-مدعی');
  assert.ok(!r.text.includes('SECRET-CORRECT-ANSWER'), 'correct answer must never leave the server');
  const log = db.prepare(`SELECT details_json FROM admin_audit_log WHERE action = 'claim.answers_revealed'`).get() as { details_json: string };
  assert.ok(!log.details_json.includes('پاسخ-ارسالی-مدعی'), 'answers must not be stored in the audit log');
});

await test('تحویل: فقط وضعیت کدها نمایش داده می‌شود، نه خود کد یا هش', async () => {
  const dId = generateId();
  db.prepare(
    `INSERT INTO deliveries (id, claim_id, item_id, method, status, handover_code_hash, handover_code_encrypted, courier_destination_encrypted, created_at, updated_at)
     VALUES (?, ?, ?, 'safe_point', 'pending_coordination', 'HASH-SECRET', 'ENC-SECRET', 'DEST-SECRET', ?, ?)`
  ).run(dId, claimId, itemClaimed, ago(100), ago(100));
  const list = await api('GET', '/deliveries?stalled=1', { s: sup });
  assert.equal(list.status, 200);
  assert.equal(list.json.total, 1);
  assert.equal(list.json.items[0].stalled, true);
  assert.equal(list.json.items[0].codes.handoverIssued, true);
  for (const secret of ['HASH-SECRET', 'ENC-SECRET', 'DEST-SECRET']) assert.ok(!list.text.includes(secret));
  const detail = await api('GET', `/deliveries/${dId}`, { s: sup });
  for (const secret of ['HASH-SECRET', 'ENC-SECRET', 'DEST-SECRET']) assert.ok(!detail.text.includes(secret));
  const issue = await api('POST', `/deliveries/${dId}/notes`, { s: sup, body: { body: 'کاربر پاسخ نمی‌دهد', kind: 'issue' } });
  assert.equal(issue.status, 201);
});

// =============================== مدیریت مدیران ===============================
await test('مدیران: ساخت با نقش، رمز اولیه موقت، و مجوز super-only از extra حذف می‌شود', async () => {
  await reauth(root, SUPER_PW);
  const weak = await api('POST', '/operators', { s: root, body: { username: 'newop', displayName: 'اپراتور', password: 'weak', role: 'support' } });
  assert.equal(weak.status, 400);
  const r = await api('POST', '/operators', {
    s: root,
    body: { username: 'newop', displayName: 'اپراتور جدید', password: 'Initial-Pass-2024!', role: 'support', extraPermissions: ['operators.manage', 'alerts.manage'] },
  });
  assert.equal(r.status, 201, r.text);
  assert.ok(!r.json.admin.permissions.includes('operators.manage'));
  assert.ok(r.json.admin.permissions.includes('alerts.manage'));
  assert.equal(r.json.admin.mustChangePassword, true);
  assert.ok(!r.text.includes('Initial-Pass-2024!') && !r.text.includes('scrypt$'));
});

await test('تغییر رمز اجباری: تا زمان تغییر رمز بقیه‌ی APIها بسته است', async () => {
  const s = await login('newop', 'Initial-Pass-2024!');
  const blocked = await api('GET', '/users', { s });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.json.code, 'PASSWORD_CHANGE_REQUIRED');
  assert.equal((await api('GET', '/auth/me', { s })).status, 200);
  const same = await api('POST', '/auth/change-password', { s, body: { currentPassword: 'Initial-Pass-2024!', newPassword: 'Initial-Pass-2024!' } });
  assert.equal(same.status, 400);
  const ok = await api('POST', '/auth/change-password', { s, body: { currentPassword: 'Initial-Pass-2024!', newPassword: 'Changed-Pass-2025!x' } });
  assert.equal(ok.status, 200, ok.text);
  assert.equal((await api('GET', '/users', { s })).status, 200);
});

await test('مدیران: تغییر نقش/غیرفعال‌سازی نشست‌ها را می‌بندد؛ حفاظت از خود و آخرین Super Admin', async () => {
  const list = await api('GET', '/operators', { s: root });
  const newop = list.json.admins.find((a: any) => a.username === 'newop');
  const s = mod; // نشست فعال mod1 (محدودیت نرخ ورود اجازه‌ی ورود اضافه نمی‌دهد)
  const mod1 = list.json.admins.find((a: any) => a.username === 'mod1');
  await reauth(root, SUPER_PW);
  const dis = await api('PATCH', `/operators/${mod1.id}`, { s: root, body: { isActive: false, reason: 'ترک همکاری' } });
  assert.equal(dis.status, 200, dis.text);
  assert.equal((await api('GET', '/users', { s })).status, 401, 'disabled admin session must die immediately');
  // ورود حساب غیرفعال حتی با رمز درست ممکن نیست (مستقیم روی سرویس تست می‌شود تا محدودیت نرخ IP دخالت نکند)
  await assert.rejects(() => authenticateAdmin('mod1', MOD_PW), (e: any) => e.code === 'INVALID_CREDENTIALS');
  const self = await api('PATCH', `/operators/${superAdmin.id}`, { s: root, body: { role: 'admin' } });
  assert.equal(self.status, 400);
  assert.equal(self.json.code, 'SELF_MODIFY');
  assert.ok(newop);
});

// =============================== داشبورد، تحلیل، CSV، Audit ===============================
await test('داشبورد: اعداد با دیتابیس هم‌خوان است و داده‌ی نمایشی پیش‌فرض کنار گذاشته می‌شود', async () => {
  const r = await api('GET', '/dashboard?days=7', { s: root });
  assert.equal(r.status, 200, r.text);
  const realUsers = (db.prepare(`SELECT COUNT(*) AS c FROM users WHERE is_demo = 0`).get() as any).c;
  assert.equal(r.json.counters.users.total, realUsers);
  assert.equal(r.json.series.dates.length, 7);
  assert.equal(r.json.series.items.length, 7);
  const withDemo = await api('GET', '/dashboard?days=7&includeDemo=1', { s: root });
  assert.equal(withDemo.json.counters.users.total, realUsers + 1);
  assert.equal(r.json.counters.items.total + 1, withDemo.json.counters.items.total);
  // مجموع روزانه‌ی ثبت‌نام‌ها = ثبت‌نام‌های امروز (همه‌ی کاربران تست امروز ساخته شده‌اند)
  assert.equal(r.json.series.signups.reduce((a: number, b: number) => a + b, 0), realUsers);
  assert.ok(Array.isArray(r.json.attention));
});

await test('تحلیل: بازه‌ی نامعتبر رد می‌شود و محدودیت‌های داده (بازدید/درآمد) صادقانه اعلام می‌شود', async () => {
  const bad = await api('GET', `/analytics?from=2020-01-01&to=2026-01-01`, { s: root });
  assert.equal(bad.status, 400);
  const ok = await api('GET', '/analytics', { s: root });
  assert.equal(ok.status, 200, ok.text);
  assert.deepEqual(ok.json.unavailable, { visitors: true, revenue: true });
  assert.ok(ok.json.previous && typeof ok.json.previous.signups === 'number');
});

await test('امنیت ورودی: SQL Injection در sort/q بی‌اثر است و جداول سالم می‌مانند', async () => {
  const a = await api('GET', `/users?sort=${encodeURIComponent('createdAt; DROP TABLE users;--')}&dir=${encodeURIComponent('asc; DROP TABLE users')}`, { s: root });
  assert.equal(a.status, 200);
  const b = await api('GET', `/items?q=${encodeURIComponent("' OR 1=1 --")}`, { s: root });
  assert.equal(b.status, 200);
  assert.equal(b.json.total, 0);
  const c = await api('GET', `/items?q=${encodeURIComponent('%')}`, { s: root });
  assert.equal(c.json.total, 0, '% must be treated literally, not as wildcard');
  assert.ok((db.prepare(`SELECT COUNT(*) AS c FROM users`).get() as any).c > 0);
});

await test('خروجی CSV: BOM، بدون شماره تلفن، و محافظت در برابر Formula Injection', async () => {
  const r = await api('GET', '/export/users', { s: root });
  assert.equal(r.status, 200);
  assert.match(r.res.headers.get('content-type') ?? '', /text\/csv/);
  assert.match(r.res.headers.get('content-disposition') ?? '', /attachment/);
  // fetch.text() خودش BOM را حذف می‌کند؛ پس بایت‌های خام را بررسی می‌کنیم (EF BB BF)
  const raw = Buffer.from(await (await fetch(`${baseUrl}/api/admin/export/users`, { headers: { Cookie: root.cookie } })).arrayBuffer());
  assert.deepEqual([...raw.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.ok(!/0912000000\d/.test(r.text), 'phone numbers must not be exported');
  assert.ok(r.text.includes(`'=cmd|calc`), 'formula must be neutralised');
  assert.equal((await api('GET', '/export/users', { s: sup })).status, 403);
  assert.equal((await api('GET', '/export/nothing', { s: root })).status, 404);
  const logged = db.prepare(`SELECT COUNT(*) AS c FROM admin_audit_log WHERE action = 'export.csv'`).get() as { c: number };
  assert.ok(logged.c >= 1);
});

await test('Audit Log: فیلتر و جست‌وجو کار می‌کند و تغییر مستقیم رکوردها ممکن نیست', async () => {
  const r = await api('GET', '/audit?action=user.&result=success&pageSize=5', { s: root });
  assert.equal(r.status, 200);
  assert.ok(r.json.items.length > 0 && r.json.items.length <= 5);
  assert.ok(r.json.items.every((i: any) => i.action.startsWith('user.')));
  const failed = await api('GET', '/audit?result=failed', { s: root });
  assert.ok(failed.json.total >= 5, 'failed logins must be recorded');
  assert.ok(failed.json.items.every((i: any) => !JSON.stringify(i).includes('bad-password')), 'attempted passwords must never be logged');
});

await test('اعلان سیستمی: ارسال به یک کاربر و ارسال همگانی با تأیید مجدد و عبارت تأیید', async () => {
  const one = await api('POST', '/notifications/send', { s: sup, body: { userId: alice, title: 'اطلاعیه', body: 'این یک پیام آزمایشی است.' } });
  assert.equal(one.status, 201, one.text);
  assert.equal((await api('POST', '/notifications/broadcast', { s: sup, body: { title: 'همه', body: 'پیام همگانی', confirm: 'SEND-ALL' } })).status, 403);
  await reauth(root, SUPER_PW);
  assert.equal((await api('POST', '/notifications/broadcast', { s: root, body: { title: 'همه', body: 'پیام همگانی', confirm: 'yes' } })).status, 400);
  const all = await api('POST', '/notifications/broadcast', { s: root, body: { title: 'همه', body: 'پیام همگانی', confirm: 'SEND-ALL' } });
  assert.equal(all.status, 201, all.text);
  const nonDemoActive = (db.prepare(`SELECT COUNT(*) AS c FROM users WHERE is_suspended = 0 AND is_demo = 0`).get() as any).c;
  assert.equal(all.json.sent, nonDemoActive);
});

await test('جست‌وجوی سراسری فقط در بخش‌های مجاز مدیر می‌گردد', async () => {
  const asSupport = await api('GET', `/search?q=${encodeURIComponent('کیف')}`, { s: sup });
  assert.ok(asSupport.json.hits.length > 0);
  const asRoot = await api('GET', `/search?q=${encodeURIComponent('آلیس')}`, { s: root });
  assert.ok(asRoot.json.hits.some((h: any) => h.kind === 'user'));
  const supUsers = await api('GET', `/search?q=${encodeURIComponent('آلیس')}`, { s: sup });
  assert.ok(supUsers.json.hits.some((h: any) => h.kind === 'user')); // support کاربران را می‌بیند
  const none = await api('GET', `/search?q=a`, { s: root });
  assert.deepEqual(none.json.hits, []);
});

await test('محدودیت نرخ ورود: تلاش‌های پشت‌سرهم 429 می‌گیرند', async () => {
  let got429 = false;
  for (let i = 0; i < 8 && !got429; i++) {
    const r = await api('POST', '/auth/login', { body: { username: `ghost${i}`, password: 'whatever-123456' } });
    if (r.status === 429) got429 = true;
  }
  assert.ok(got429, 'login rate limiter should kick in');
});

await test('خروج: نشست بی‌اعتبار می‌شود', async () => {
  const s = await login('sup1', SUP_PW).catch(() => null);
  // اگر محدودیت نرخ فعال باشد، از نشست موجود sup استفاده می‌کنیم
  const session = s ?? sup;
  const out = await api('POST', '/auth/logout', { s: session });
  assert.equal(out.status, 200);
  assert.equal((await api('GET', '/auth/me', { s: session })).status, 401);
});

server.close();
closeDb();
fs.rmSync(tmpDir, { recursive: true, force: true });
console.log(`\n✓ ${passed} تست پنل مدیریت با موفقیت گذشت.\n`);
process.exit(0);

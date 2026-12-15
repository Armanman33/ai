/**
 * ابزار خط فرمان مدیریت حساب‌های پنل مدیریت (فقط روی خود سرور اجرا می‌شود).
 *
 * ساخت اولین Super Admin (ثبت‌نام عمومی برای مدیر وجود ندارد):
 *   npm --prefix server run admin -- create --username armanman --name "آرمان"
 *
 * روی سرور Production (بعد از build):
 *   node server/dist/scripts/adminCli.js create --username armanman --name "آرمان"
 *
 * دستورها: create | reset-password | unlock | list
 * رمز عبور هرگز به‌صورت آرگومان گرفته نمی‌شود (در history شل می‌ماند)؛ با پرسش مخفی دریافت می‌شود.
 */
import readline from 'node:readline';
import { closeDb, getDb } from '../db/database.js';
import {
  countActiveSuperAdmins,
  createAdmin,
  getAdminByUsername,
  listAdmins,
  setAdminPassword,
} from '../admin/adminAccounts.js';
import { writeAdminAudit } from '../admin/adminAudit.js';
import { ROLES, isRole, type AdminRole } from '../admin/permissions.js';

function parseArgs(argv: string[]): { cmd: string; flags: Record<string, string | true> } {
  const [cmd = 'help', ...rest] = argv;
  const flags: Record<string, string | true> = {};
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = rest[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        flags[key] = next;
        i++;
      } else flags[key] = true;
    }
  }
  return { cmd, flags };
}

function askHidden(prompt: string): Promise<string> {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    if (!stdin.isTTY) {
      // ورودی از pipe (مثلاً برای خودکارسازی)
      const rl = readline.createInterface({ input: stdin });
      rl.once('line', (line) => {
        rl.close();
        resolve(line);
      });
      return;
    }
    process.stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let value = '';
    const onData = (ch: string) => {
      for (const c of ch) {
        if (c === '\n' || c === '\r' || c === '\u0004') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.removeListener('data', onData);
          process.stdout.write('\n');
          resolve(value);
          return;
        }
        if (c === '\u0003') {
          process.stdout.write('\n');
          process.exit(130);
        }
        if (c === '\u007f' || c === '\b') value = value.slice(0, -1);
        else value += c;
      }
    };
    stdin.on('data', onData);
  });
}

async function readNewPassword(): Promise<string> {
  const p1 = await askHidden('رمز عبور جدید (حداقل ۱۲ نویسه، حرف و عدد): ');
  if (!process.stdin.isTTY) return p1;
  const p2 = await askHidden('تکرار رمز عبور: ');
  if (p1 !== p2) throw new Error('دو رمز با هم یکسان نیستند.');
  return p1;
}

function systemCtx() {
  return { adminId: null, username: `cli:${process.env.USER ?? 'server'}`, ip: null, userAgent: 'adminCli' };
}

async function main(): Promise<void> {
  const { cmd, flags } = parseArgs(process.argv.slice(2));
  getDb(); // اجرای migration ها

  if (cmd === 'create') {
    const username = typeof flags.username === 'string' ? flags.username : '';
    const displayName = typeof flags.name === 'string' ? flags.name : username;
    const role = (typeof flags.role === 'string' ? flags.role : 'super_admin') as AdminRole;
    if (!username) throw new Error('--username الزامی است.');
    if (!isRole(role)) throw new Error(`نقش نامعتبر است. مقادیر مجاز: ${ROLES.join(', ')}`);
    if (role === 'super_admin' && countActiveSuperAdmins() > 0 && flags['allow-additional'] !== true) {
      throw new Error('از قبل یک Super Admin فعال وجود دارد. برای ساخت Super Admin دیگر از --allow-additional استفاده کنید، یا از داخل پنل مدیر جدید بسازید.');
    }
    const password = await readNewPassword();
    const admin = await createAdmin({ username, displayName, password, role, createdBy: null, mustChangePassword: false });
    writeAdminAudit({ ctx: systemCtx(), action: 'operator.created_by_cli', entityType: 'admin', entityId: admin.id, details: { username, role } });
    console.log(`✔ حساب «${admin.username}» با نقش «${admin.role}» ساخته شد. حالا از آدرس /admin وارد شوید.`);
    return;
  }

  if (cmd === 'reset-password') {
    const username = typeof flags.username === 'string' ? flags.username : '';
    const admin = username ? getAdminByUsername(username) : null;
    if (!admin) throw new Error('حسابی با این نام کاربری پیدا نشد.');
    const password = await readNewPassword();
    await setAdminPassword(admin.id, password, true);
    writeAdminAudit({ ctx: systemCtx(), action: 'operator.password_reset_by_cli', entityType: 'admin', entityId: admin.id });
    console.log('✔ رمز عوض شد، قفل حساب برداشته شد و همه‌ی نشست‌های آن بسته شد. در ورود بعدی باید رمز را دوباره عوض کند.');
    return;
  }

  if (cmd === 'unlock') {
    const username = typeof flags.username === 'string' ? flags.username : '';
    const admin = username ? getAdminByUsername(username) : null;
    if (!admin) throw new Error('حسابی با این نام کاربری پیدا نشد.');
    getDb().prepare(`UPDATE admins SET failed_logins = 0, locked_until = NULL WHERE id = ?`).run(admin.id);
    writeAdminAudit({ ctx: systemCtx(), action: 'operator.unlocked_by_cli', entityType: 'admin', entityId: admin.id });
    console.log('✔ قفل حساب برداشته شد.');
    return;
  }

  if (cmd === 'list') {
    for (const a of listAdmins()) {
      console.log(`${a.username}\t${a.role}\t${a.isActive ? 'active' : 'disabled'}\t${a.lastLoginAt ?? '-'}`);
    }
    return;
  }

  console.log('دستورها: create --username X [--name "نام"] [--role super_admin] | reset-password --username X | unlock --username X | list');
}

main()
  .catch((err) => {
    console.error('✖', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => closeDb());

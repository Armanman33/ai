import crypto from 'node:crypto';

/**
 * هش رمز عبور با scrypt (داخلی Node، بدون وابستگی خارجی).
 * قالب ذخیره: scrypt$N$r$p$salt(base64url)$hash(base64url)
 * پارامترها داخل خود رشته ذخیره می‌شوند تا بعداً بتوان سخت‌ترشان کرد بدون خراب شدن رمزهای قدیمی.
 */
const N = 16384;
const R = 8;
const P = 1;
const KEYLEN = 64;

function scryptAsync(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password.normalize('NFKC'), salt, KEYLEN, { N: n, r, p, maxmem: 128 * n * r * 2 }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const key = await scryptAsync(password, salt, N, R, P);
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (!Number.isInteger(n) || !Number.isInteger(r) || !Number.isInteger(p) || n > 1 << 20) return false;
  const salt = Buffer.from(parts[4], 'base64url');
  const expected = Buffer.from(parts[5], 'base64url');
  const actual = await scryptAsync(password, salt, n, r, p);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

/** برای جلوگیری از تفاوت زمانی بین «کاربر وجود ندارد» و «رمز غلط است» */
let dummyHash: Promise<string> | null = null;
export async function burnPasswordCheck(password: string): Promise<void> {
  dummyHash ??= hashPassword('dummy-password-for-timing-equalisation');
  await verifyPassword(password, await dummyHash);
}

const COMMON_PASSWORDS = new Set([
  'password',
  'password123',
  '123456789012',
  'qwertyuiopas',
  'admin1234567',
  'chikoja12345',
  'chikojaadmin',
]);

/** سیاست رمز: حداقل ۱۲ نویسه، شامل حرف و عدد، و نه رمز رایج یا شبیه نام کاربری */
export function validatePasswordStrength(password: string, username = ''): string | null {
  if (password.length < 12) return 'رمز عبور باید حداقل ۱۲ نویسه باشد.';
  if (password.length > 128) return 'رمز عبور بیش از حد طولانی است.';
  if (!/[A-Za-z\u0600-\u06FF]/.test(password) || !/\d/.test(password)) {
    return 'رمز عبور باید هم حرف و هم عدد داشته باشد.';
  }
  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lower)) return 'این رمز عبور بسیار رایج است.';
  if (username && lower.includes(username.toLowerCase())) return 'رمز عبور نباید شامل نام کاربری باشد.';
  if (/^(.)\1+$/.test(password)) return 'رمز عبور نباید یک نویسه‌ی تکراری باشد.';
  return null;
}

import { and, eq, lt, gt, desc, count, sql } from 'drizzle-orm';
import { customers, sessions, otp, limits } from './db/schema.js';
import { createHash, createHmac, randomInt, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { demoAccounts } from './demo-auth.mjs';
import { problem, phoneNumber, cleanText } from './commerce-store.mjs';

const sha = (value) => createHash('sha256').update(value).digest('hex');
export function appendCookie(res, value) {
  const previous = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', [...(Array.isArray(previous) ? previous : previous ? [previous] : []), value]);
}
export function smsTransport({ dataDir, development = false, env = process.env, fetcher = fetch }) {
  const demo = demoAccounts(env);
  if (demo) return { mode: 'demo', accounts: demo, async send() {} };
  if (env.LISHA_SMS_DRIVER === 'kavenegar' || env.KAVENEGAR_API_KEY) {
    if (!env.KAVENEGAR_API_KEY || !env.KAVENEGAR_TEMPLATE)
      return {
        mode: 'unavailable',
        async send() {
          problem('سرویس پیامک هنوز تنظیم نشده است.', 503);
        },
      };
    return {
      mode: 'sms',
      async send({ phone, code }) {
        let result;
        try {
          const response = await fetcher(
            `https://api.kavenegar.com/v1/${encodeURIComponent(env.KAVENEGAR_API_KEY)}/verify/lookup.json`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: new URLSearchParams({
                receptor: phone,
                token: code,
                template: env.KAVENEGAR_TEMPLATE,
                type: 'sms',
              }),
              signal: AbortSignal.timeout(12000),
            },
          );
          result = await response.json();
          if (!response.ok || result?.return?.status !== 200) throw Error('delivery');
        } catch {
          problem('پیامک ارسال نشد؛ کمی بعد دوباره تلاش کن.', 503);
        }
      },
    };
  }
  if (
    development &&
    env.NODE_ENV !== 'production' &&
    (!env.LISHA_SMS_DRIVER || env.LISHA_SMS_DRIVER === 'development')
  )
    return {
      mode: 'development',
      async send(message) {
        const folder = path.join(dataDir, 'development-otp');
        await mkdir(folder, { recursive: true });
        await writeFile(
          path.join(folder, `${message.phone}.json`),
          JSON.stringify({ ...message, notice: 'LOCAL DEVELOPMENT ONLY - no SMS sent' }),
          { mode: 0o600 },
        );
      },
    };
  return {
    mode: 'unavailable',
    async send() {
      problem('ورود پیامکی هنوز به پنل پیامک متصل نشده است.', 503);
    },
  };
}
export class CustomerAuth {
  constructor(store, { sms, now = Date.now, secureCookie = false } = {}) {
    this.store = store;
    this.sms = sms;
    this.now = now;
    this.secureCookie = secureCookie;
    this.secret = store.otpSecret;
    this.demo = sms.mode === 'demo';
    this.demoAccounts = this.demo ? sms.accounts : [];
  }
  digest(id, phone, code, purpose = 'customer') {
    return createHmac('sha256', this.secret).update(`${purpose}:${id}:${phone}:${code}`).digest('hex');
  }
  isAdminPhone(phone) {
    return this.demo
      ? this.demoAccounts.some((a) => a.phone === phone && a.role === 'admin')
      : this.store.isAdmin(phone);
  }
  sessionDigest(token) {
    return sha(this.demo ? `demo:${token}` : token);
  }
  async checkPurpose(phone, purpose) {
    if (this.demo && !this.demoAccounts.some((a) => a.phone === phone))
      problem('در نسخهٔ دمو از شماره و رمز حساب آزمایشی استفاده کن.', 403);
    if (!['customer', 'admin'].includes(purpose)) problem('روش ورود معتبر نیست.');
    const admin = await this.isAdminPhone(phone);
    if (purpose === 'admin' && !admin)
      problem('این شماره دسترسی مدیریت ندارد؛ از پروفایل مشتری وارد شو.', 403);
    if (purpose === 'customer' && admin)
      problem('این شماره مربوط به مدیر است؛ از صفحهٔ ورود مدیریت در /admin وارد شو.', 403);
  }
  async limit(key, max, windowMs) {
    const now = this.now();
    await this.store.db.delete(limits).where(lt(limits.created_at, now - 86400000));
    const [row] = await this.store.db
      .select({ n: count() })
      .from(limits)
      .where(and(eq(limits.key, key), gt(limits.created_at, now - windowMs)));
    if (row.n >= max) problem('تعداد تلاش‌ها زیاد شده؛ کمی بعد دوباره امتحان کن.', 429);
    await this.store.db.insert(limits).values({ key, created_at: now });
  }
  async request(value, ip, purpose = 'customer') {
    if (this.demo) problem('برای ورود دمو، شماره و رمز ثابت را وارد کن.');
    const phone = phoneNumber(value),
      now = this.now();
    await this.checkPurpose(phone, purpose);
    if (this.sms.mode === 'unavailable') problem('ورود پیامکی هنوز به پنل پیامک متصل نشده است.', 503);
    const id = randomUUID(),
      code = String(randomInt(100000, 1000000)),
      expiresAt = now + 120000;
    await this.store.transaction(async () => {
      const [recent] = await this.store.db
        .select()
        .from(otp)
        .where(eq(otp.phone, phone))
        .orderBy(desc(otp.created_at))
        .limit(1);
      if (recent && recent.created_at > now - 60000) problem('برای دریافت کد تازه یک دقیقه صبر کن.', 429);
      await this.limit(`otp:ip:${sha(ip)}`, 20, 3600000);
      await this.limit(`otp:phone:${sha(phone)}`, 5, 3600000);
      await this.store.db.update(otp).set({ consumed: 1 }).where(eq(otp.phone, phone));
      await this.store.db
        .insert(otp)
        .values({
          id,
          phone,
          digest: this.digest(id, phone, code, purpose),
          expires_at: expiresAt,
          created_at: now,
        });
    }, 'auth');
    try {
      await this.sms.send({ id, phone, code, expiresAt });
    } catch (e) {
      await this.store.db.update(otp).set({ consumed: 1 }).where(eq(otp.id, id));
      throw e;
    }
    return { challengeId: id, expiresAt, retryAfter: 60, mode: this.sms.mode };
  }
  async verify(body, req, res, purpose = 'customer') {
    if (this.demo) problem('برای ورود دمو، شماره و رمز ثابت را وارد کن.');
    const phone = phoneNumber(body.phone),
      code = String(body.code || '')
        .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776))
        .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632));
    if (!/^[0-9]{6}$/.test(code) || typeof body.challengeId !== 'string')
      problem('کد شش‌رقمی معتبر وارد کن.');

    const error = await this.store.transaction(async () => {
      await this.limit(`verify:${sha(phone)}`, 20, 3600000);
      const [row] = await this.store.db
        .select()
        .from(otp)
        .where(and(eq(otp.id, body.challengeId), eq(otp.phone, phone)));
      if (!row || row.consumed || row.attempts >= 5 || row.expires_at <= this.now())
        return 'کد نامعتبر است یا زمان آن تمام شده؛ کد تازه بگیر.';
      await this.store.db
        .update(otp)
        .set({ attempts: sql`attempts+1` })
        .where(eq(otp.id, row.id));
      if (
        !timingSafeEqual(
          Buffer.from(row.digest, 'hex'),
          Buffer.from(this.digest(row.id, phone, code, purpose), 'hex'),
        )
      )
        return 'کد واردشده درست نیست.';
      await this.checkPurpose(phone, purpose);
      await this.store.db.update(otp).set({ consumed: 1 }).where(eq(otp.id, row.id));
    }, 'auth');
    if (error) problem(error);
    if (this.sms.mode === 'development')
      unlink(path.join(this.store.dataDir, 'development-otp', `${phone}.json`)).catch(() => {});
    return this.startSession(phone, '', req, res);
  }
  async verifyDemo(body, req, res, purpose = 'customer') {
    if (!this.demo) problem('ورود با رمز ثابت فعال نیست.', 404);
    const phone = phoneNumber(body.phone);
    await this.store.transaction(async () => {
      await this.limit(`demo:ip:${sha(req.socket.remoteAddress || 'local')}`, 100, 3600000);
      await this.limit(`demo:phone:${sha(phone)}`, 30, 3600000);
    }, 'auth');
    const account = this.demoAccounts.find((a) => a.phone === phone && a.role === purpose);
    const code = String(body.code || '')
      .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776))
      .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632));
    if (!account || !timingSafeEqual(Buffer.from(sha(code), 'hex'), Buffer.from(sha(account.code), 'hex')))
      problem('شماره یا رمز ورود دمو درست نیست.', 400);

    return this.startSession(phone, account.name, req, res);
  }
  async startSession(phone, name, req, res) {
    const token = randomBytes(32).toString('hex');
    const customer = await this.store.transaction(async () => {
      await this.store.db
        .insert(customers)
        .values({ id: randomUUID(), phone, name, created_at: this.now() })
        .onConflictDoNothing();
      const [row] = await this.store.db.select().from(customers).where(eq(customers.phone, phone));
      await this.removeSession(req);
      await this.store.db
        .insert(sessions)
        .values({
          digest: this.sessionDigest(token),
          customer_id: row.id,
          expires_at: this.now() + 7 * 86400000,
        });
      return this.publicCustomer(row);
    }, 'auth');
    appendCookie(
      res,
      `lisha_auth=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${this.secureCookie || req.socket.encrypted ? '; Secure' : ''}`,
    );
    return customer;
  }
  sessionToken(req) {
    return /(?:^|;\s*)lisha_auth=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  }

  async identity(req) {
    const token = this.sessionToken(req);
    if (!token) return null;
    const [row] = await this.store.db
      .select({ customer: customers })
      .from(sessions)
      .innerJoin(customers, eq(sessions.customer_id, customers.id))
      .where(and(eq(sessions.digest, this.sessionDigest(token)), gt(sessions.expires_at, this.now())));
    return row ? this.publicCustomer(row.customer) : null;
  }
  async publicCustomer(row) {
    return {
      id: row.id,
      name: row.name,
      phone: row.phone,
      role: (await this.isAdminPhone(row.phone)) ? 'admin' : 'customer',
      createdAt: row.created_at,
    };
  }
  async removeSession(req) {
    const token = this.sessionToken(req);
    if (token) await this.store.db.delete(sessions).where(eq(sessions.digest, this.sessionDigest(token)));
  }
  async logout(req, res) {
    await this.removeSession(req);
    appendCookie(
      res,
      `lisha_auth=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${this.secureCookie || req.socket.encrypted ? '; Secure' : ''}`,
    );
  }
  require(user) {
    if (!user) problem('برای ادامه ابتدا با شماره موبایل وارد شو.', 401);
    return user;
  }
  requireAdmin(user) {
    this.require(user);
    if (user.role !== 'admin') problem('این بخش فقط برای مدیر فروشگاه است.', 403);
    return user;
  }

  async update(user, body) {
    this.require(user);
    const name = cleanText(body.name, 80);
    if (!name) problem('نام و نام خانوادگی را وارد کن.');
    await this.store.db.update(customers).set({ name }).where(eq(customers.id, user.id));
    return { ...user, name };
  }
}

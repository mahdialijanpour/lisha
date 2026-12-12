import { and, eq, gt, lt, or, desc, inArray, sql } from 'drizzle-orm';
import { payments as pay, reservations as holds, variants, products } from './db/schema.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { problem, integer } from './commerce-store.mjs';

// Provider amounts are always derived from the saved order, in integer rials.
export function zarinpalGateway({ env = process.env, fetcher = fetch } = {}) {
  const sandbox = env.ZARINPAL_SANDBOX === 'true';
  const publicUrl = (env.LISHA_PUBLIC_URL || '').replace(/\/$/, '');
  let validUrl = false;
  try {
    const u = new URL(publicUrl);
    validUrl =
      u.protocol === 'https:' ||
      (sandbox && u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname));
  } catch {}
  const available = !!env.ZARINPAL_MERCHANT_ID && validUrl;
  const api = sandbox ? 'https://sandbox.zarinpal.com' : 'https://payment.zarinpal.com';
  const pay = api;
  async function call(method, body) {
    const response = await fetcher(`${api}/pg/v4/payment/${method}.json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ merchant_id: env.ZARINPAL_MERCHANT_ID, ...body }),
      signal: AbortSignal.timeout(15000),
    });
    const result = await response.json();
    if (!response.ok) throw Error('gateway_unavailable');
    return result;
  }
  return {
    provider: 'zarinpal',
    available,
    sandbox,
    publicUrl,
    async create({ amount, callbackUrl, order }) {
      const result = await call('request', {
        amount: amount * 10,
        currency: 'IRR',
        description: `سفارش لیشا ${order.id}`,
        callback_url: callbackUrl,
        metadata: { mobile: order.customer.phone },
      });
      if (result.data?.code !== 100 || !/^A[A-Za-z0-9]{10,100}$/.test(result.data.authority || ''))
        problem('درگاه درخواست پرداخت را نپذیرفت؛ دوباره تلاش کن.', 502);
      return {
        authority: result.data.authority,
        redirectUrl: `${pay}/pg/StartPay/${encodeURIComponent(result.data.authority)}`,
      };
    },
    async verify({ authority, amount }) {
      const result = await call('verify', { authority, amount: amount * 10 });
      if ([100, 101].includes(result.data?.code) && result.data.ref_id)
        return { paid: true, reference: String(result.data.ref_id) };
      const code = result.errors?.code ?? result.data?.code;
      // Only definitive terminal failures release a reservation. A temporary response is retried.
      if ([-21, -22, -33, -34, -51, -54].includes(code)) return { paid: false };
      throw Error('verification_uncertain');
    },
  };
}

export class Payments {
  constructor(store, gateway) {
    this.store = store;
    this.gateway = gateway;
  }
  config() {
    return {
      available: this.gateway.available,
      provider: this.gateway.provider,
      sandbox: !!this.gateway.sandbox,
    };
  }
  async start(orderId, customer, selection = {}) {
    if (selection.provider && selection.provider !== this.gateway.provider)
      problem('این درگاه برای پرداخت فعال نیست.');
    if (!this.gateway.available) problem('درگاه پرداخت هنوز تنظیم نشده است؛ سفارش تو محفوظ است.', 503);
    const store = this.store;
    let order,
      payment,
      reused = false;
    await store.transaction(async () => {
      order = await store.getOrder(orderId);
      if (!order || order.customerId !== customer.id) problem('سفارش پیدا نشد.', 404);
      if (selection.expectedTotal !== undefined && selection.expectedTotal !== order.totals.finalTotal)
        problem('مبلغ سفارش تغییر کرده؛ مبلغ تازه را بررسی و دوباره پرداخت کن.', 409);
      if (order.source?.type === 'external')
        problem('دریافت وجه سفارش خارج از سایت در پنل مدیریت ثبت می‌شود.', 409);
      if (order.paymentStatus === 'paid' || order.refundRequired)
        problem('این سفارش قبلاً پرداخت شده است.', 409);
      if (order.status !== 'awaiting_payment' || !integer(order.totals.finalTotal, 1000, 100_000_000_000))
        problem('سفارش هنوز برای پرداخت تأیید نشده است.', 409);

      const [active] = await store.db
        .select()
        .from(pay)
        .where(
          and(
            eq(pay.order_id, orderId),
            inArray(pay.status, ['creating', 'pending', 'verifying', 'uncertain']),
            gt(pay.expires_at, Date.now()),
          ),
        )
        .orderBy(desc(pay.created_at))
        .limit(1);
      if (active) {
        if (active.status === 'pending' && active.redirect_url) {
          payment = active;
          reused = true;
          return;
        }
        problem('یک پرداخت در حال بررسی است؛ کمی بعد وضعیت سفارش را تازه کن.', 409);
      }
      const counts = new Map();
      for (const item of order.items)
        counts.set(item.variantId, (counts.get(item.variantId) || 0) + item.qty);

      for (const [id, qty] of counts) {
        const [v] = await store.db.select().from(variants).where(eq(variants.id, id));
        if (!v?.active || !(await store.product(v.product_id)) || v.stock - (await store.reserved(id)) < qty)
          problem('موجودی یکی از رنگ‌ها یا سایزهای سفارش کافی نیست؛ با فروشگاه هماهنگ کن.', 409);
      }
      payment = {
        id: randomUUID(),
        state: randomBytes(24).toString('hex'),
        expires_at: Date.now() + 20 * 60000,
        amount: order.totals.finalTotal,
      };
      await store.db
        .insert(pay)
        .values({
          ...payment,
          order_id: orderId,
          provider: this.gateway.provider,
          status: 'creating',
          created_at: Date.now(),
        });
      await store.db
        .insert(holds)
        .values(
          [...counts].map(([variant_id, qty]) => ({
            payment_id: payment.id,
            variant_id,
            qty,
            expires_at: payment.expires_at,
          })),
        );
    });
    if (reused) return { redirectUrl: payment.redirect_url, expiresAt: payment.expires_at };
    try {
      const callbackUrl = `${this.gateway.publicUrl}/api/payments/callback?paymentId=${payment.id}&state=${payment.state}`;
      const result = await this.gateway.create({ amount: payment.amount, order, callbackUrl });

      await store.transaction(async () => {
        await store.db
          .update(pay)
          .set({ status: 'pending', authority: result.authority, redirect_url: result.redirectUrl })
          .where(and(eq(pay.id, payment.id), eq(pay.status, 'creating')));
        await store.audit(customer.id, 'payment.start', orderId, {
          paymentId: payment.id,
          amount: payment.amount,
        });
      });
      return { redirectUrl: result.redirectUrl, expiresAt: payment.expires_at };
    } catch (error) {
      await store.db
        .update(pay)
        .set({ status: 'failed', error: 'ارتباط اولیه با درگاه برقرار نشد.' })
        .where(and(eq(pay.id, payment.id), eq(pay.status, 'creating')));
      problem(
        error.status ? error.message : 'ارتباط با درگاه برقرار نشد؛ دوباره تلاش کن.',
        error.status || 503,
      );
    }
  }
  async callback(query) {
    const store = this.store;
    const [p] = await store.db
      .select()
      .from(pay)
      .where(eq(pay.id, query.get('paymentId') || ''));
    if (!p || p.state !== query.get('state') || !p.authority || p.authority !== query.get('Authority'))
      problem('اطلاعات برگشت از درگاه معتبر نیست.', 400);
    const started = Date.now();
    const [claimed] = await store.db
      .update(pay)
      .set({ status: 'verifying', processing_at: started })
      .where(
        and(
          eq(pay.id, p.id),
          or(
            inArray(pay.status, ['pending', 'uncertain']),
            and(eq(pay.status, 'verifying'), lt(pay.processing_at, started - 60000)),
          ),
        ),
      )
      .returning({ id: pay.id });
    if (!claimed) return p.order_id;
    const ownsVerification = and(
      eq(pay.id, p.id),
      eq(pay.status, 'verifying'),
      eq(pay.processing_at, started),
    );
    let result;
    try {
      result = await this.gateway.verify({ authority: p.authority, amount: p.amount });
    } catch {
      await store.db
        .update(pay)
        .set({ status: 'uncertain', error: 'نتیجهٔ پرداخت نیاز به استعلام دوباره دارد.' })
        .where(ownsVerification);
      return p.order_id;
    }
    await store.transaction(async () => {
      const [fresh] = await store.db.select().from(pay).where(ownsVerification).for('update');
      if (!fresh) return;
      const order = await store.getOrder(p.order_id);
      if (!result.paid) {
        await store.db
          .update(pay)
          .set({ status: 'failed', error: 'پرداخت توسط درگاه تأیید نشد.' })
          .where(eq(pay.id, p.id));
        return;
      }
      if (order.paymentStatus === 'paid') {
        await store.db
          .update(pay)
          .set({ status: 'duplicate_paid', reference: result.reference })
          .where(eq(pay.id, p.id));
        order.refundRequired = true;
        order.refundReason = 'duplicate_payment';
        await store.saveOrder(order);
        return;
      }
      const reservations = await store.db
        .select({
          variant_id: holds.variant_id,
          qty: holds.qty,
          stock: variants.stock,
          product: variants.product_id,
          reserved: store.reservedQuantity(Date.now(), p.id),
        })
        .from(holds)
        .innerJoin(variants, eq(holds.variant_id, variants.id))
        .where(eq(holds.payment_id, p.id));
      const mismatch = order.totals.finalTotal !== p.amount || order.status === 'cancelled';
      const shortage =
        mismatch || !reservations.length || reservations.some((r) => r.stock - r.reserved < r.qty);
      if (!shortage) {
        for (const r of reservations) {
          await store.db
            .update(variants)
            .set({ stock: sql`stock-${r.qty}`, version: sql`version+1` })
            .where(eq(variants.id, r.variant_id));
          await store.db
            .update(products)
            .set({ version: sql`version+1`, updated_at: Date.now() })
            .where(eq(products.id, r.product));
          await store.ledger(r.variant_id, -r.qty, `payment:${p.id}`, 'gateway');
        }
        await store.db.update(holds).set({ consumed: 1 }).where(eq(holds.payment_id, p.id));
      }
      order.paymentStatus = 'paid';
      order.status = shortage ? 'paid_stock_issue' : 'paid';
      order.paidAt = new Date().toISOString();
      order.paymentReference = result.reference;
      order.paidAmountToman = p.amount;
      if (shortage) {
        order.refundRequired = true;
        order.refundReason = mismatch
          ? 'order_changed_after_payment_started'
          : 'stock_unavailable_after_late_payment';
      }

      await store.db
        .update(pay)
        .set({ status: shortage ? 'paid_stock_issue' : 'paid', reference: result.reference, error: null })
        .where(eq(pay.id, p.id));
      await store.saveOrder(order);
      await store.audit('gateway', 'payment.verified', order.id, {
        paymentId: p.id,
        reference: result.reference,
        shortage,
      });
    });
    return p.order_id;
  }
  async retry(orderId, customer) {
    const order = await this.store.getOrder(orderId);
    if (!order || (order.customerId !== customer.id && customer.role !== 'admin'))
      problem('سفارش پیدا نشد.', 404);
    const [p] = await this.store.db
      .select()
      .from(pay)
      .where(and(eq(pay.order_id, orderId), inArray(pay.status, ['pending', 'uncertain', 'verifying'])))
      .orderBy(desc(pay.created_at))
      .limit(1);
    if (p?.authority)
      await this.callback(new URLSearchParams({ paymentId: p.id, state: p.state, Authority: p.authority }));
    return this.store.receipt(await this.store.getOrder(orderId));
  }
}

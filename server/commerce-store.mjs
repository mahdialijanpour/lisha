import { mkdirSync } from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID, randomBytes } from 'node:crypto';
import path from 'node:path';
import { eq, and, desc, sql, inArray } from 'drizzle-orm';
import * as t from './db/schema.js';
import { connect } from './db/connection.mjs';
import { models } from '../shared/print-spec.js';

export const problem = (message, status = 400) => {
  throw Object.assign(new Error(message), { status });
};
export const cleanText = (value, max = 600) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
export const integer = (n, min = 0, max = 1_000_000_000) => Number.isSafeInteger(n) && n >= min && n <= max;
export function phoneNumber(value) {
  const digits = String(value || '')
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632))
    .replace(/[\s()-]/g, '')
    .replace(/^(\+98|0098)/, '0');
  if (!/^09\d{9}$/.test(digits)) problem('شماره موبایل را به صورت ۰۹xxxxxxxxx وارد کن.');
  return digits;
}
// A hidden category pauses its ready-made items. The print studio uses its own blank inventory.
export const publicProduct = sql`${t.products.payload}->>'status'='active' AND
  (${t.products.payload}->>'type'='custom' OR ${t.products.payload}->>'category' in
    (SELECT id FROM categories WHERE published))`;
export const productImage = (value) => {
  const image = cleanText(value, 200);
  if (/^[a-zA-Z0-9_-]+\.(png|webp|jpe?g)$/.test(image)) return `/assets/${image}`;
  if (
    /^\/assets\/[a-zA-Z0-9_-]+\.(png|webp|jpe?g)$/.test(image) ||
    /^\/api\/catalog\/media\/[a-f0-9]{32}$/.test(image)
  )
    return image;
  problem('تصویر را از فایل‌های سایت انتخاب یا بارگذاری کن.');
};

export class CommerceStore {
  #transaction = new AsyncLocalStorage();
  constructor(dataDir, connection = connect()) {
    mkdirSync(dataDir, { recursive: true });
    this.dataDir = path.resolve(dataDir);
    this.connection = connection;
  }
  get db() {
    return this.#transaction.getStore() ?? this.connection.db;
  }
  async transaction(fn, lock = 'commerce') {
    if (this.#transaction.getStore()) return fn();
    return this.db.transaction(async (tx) => {
      // Every process must serialize inventory, order and payment decisions together.
      // Provider requests are made after commit. Authentication uses separate locks.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(current_schema()),hashtext(${lock}))`);
      return this.#transaction.run(tx, fn);
    });
  }
  async initialize() {
    await this.transaction(async () => {
      if (!(await this.setting('otpSecret')))
        await this.setSetting('otpSecret', randomBytes(32).toString('hex'));
    });
    this.otpSecret = await this.setting('otpSecret');
    return this;
  }
  async setting(key) {
    const [row] = await this.db.select().from(t.settings).where(eq(t.settings.key, key));
    return row ? JSON.parse(row.value) : null;
  }
  async setSetting(key, data) {
    const value = JSON.stringify(data);
    await this.db
      .insert(t.settings)
      .values({ key, value })
      .onConflictDoUpdate({ target: t.settings.key, set: { value } });
  }
  async audit(actor, action, resource, details = {}) {
    await this.db
      .insert(t.audit)
      .values({ id: randomUUID(), actor, action, resource, details, created_at: Date.now() });
  }
  async ledger(variant_id, delta, reason, actor) {
    await this.db
      .insert(t.inventory_ledger)
      .values({ id: randomUUID(), variant_id, delta, reason, actor, created_at: Date.now() });
  }
  async updateProduct({ variants, version, available, ...payload }) {
    await this.db
      .update(t.products)
      .set({ payload, version: sql`version+1`, updated_at: Date.now() })
      .where(eq(t.products.id, payload.id));
  }
  reservedQuantity(now = Date.now(), exceptPayment = '') {
    return sql`(SELECT coalesce(sum(r.qty),0)::int FROM reservations r JOIN payments p ON p.id=r.payment_id
    WHERE r.variant_id="variants"."id" AND r.consumed=0 AND r.expires_at>${now} AND r.payment_id<>${exceptPayment}
    AND p.status IN ('creating','pending','verifying','uncertain'))`;
  }
  async reserved(id, now, exceptPayment) {
    const [row] = await this.db
      .select({ qty: this.reservedQuantity(now, exceptPayment) })
      .from(t.variants)
      .where(eq(t.variants.id, id));
    return row?.qty ?? 0;
  }
  async products(admin = false, id) {
    const rows = await this.db
      .select({ p: t.products, v: t.variants, reserved: this.reservedQuantity() })
      .from(t.products)
      .leftJoin(t.variants, eq(t.products.id, t.variants.product_id))
      .where(and(id === undefined ? undefined : eq(t.products.id, id), admin ? undefined : publicProduct))
      .orderBy(t.products.position, t.variants.position);
    const items = new Map();
    for (const { p, v, reserved } of rows) {
      if (!items.has(p.id)) {
        const product = {
          featured: false,
          homePosition: 0,
          ...p.payload,
          version: p.version,
          variants: [],
          available: 0,
        };
        items.set(p.id, product);
      }
      if (!v || (!admin && !v.active)) continue;
      const available = Math.max(0, v.stock - reserved);
      const item = items.get(p.id);
      if (v.active) item.available += available;
      item.variants.push({
        id: v.id,
        sku: v.sku,
        size: v.size,
        colorId: v.color_id,
        colorName: v.color_name,
        colorHex: v.color_hex,
        active: !!v.active,
        price: v.price,
        available,
        ...(admin ? { stock: v.stock, reserved, version: v.version } : {}),
      });
    }
    return [...items.values()];
  }
  async product(id, { admin = false } = {}) {
    if (typeof id !== 'string') return null;
    return (await this.products(admin, id))[0] ?? null;
  }
  async saveProduct(body, actor, id) {
    return this.transaction(async () => {
      if (!body || typeof body !== 'object') problem('اطلاعات محصول معتبر نیست.');
      const current = id ? await this.product(id, { admin: true }) : null;
      if (id && !current) problem('محصول پیدا نشد.', 404);
      if (current && body.version !== current.version)
        problem('محصول یا موجودی آن تغییر کرده؛ اطلاعات تازه را دریافت کن.', 409);
      const type = current?.type || body.type || 'ready',
        kind = current?.kind || body.kind;
      const productId = id || (type === 'custom' ? 'blank-' + kind : cleanText(body.id, 80) || `product-${randomBytes(8).toString('hex')}`);
      if (type !== 'custom' && !current && Object.keys(models).some(k => productId === 'blank-' + k))
        problem('این شناسه برای لباس خام رزرو شده است.');
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(productId))
        problem('شناسه محصول فقط شامل حروف انگلیسی کوچک، عدد و خط تیره باشد.');
      if (!current && (await this.product(productId, { admin: true })))
        problem('این شناسه محصول از قبل وجود دارد.', 409);
      const frame = type === 'ready' && (body.includedPrint === undefined ? current?.includedPrint : body.includedPrint);
      if (frame && ![frame.widthCm, frame.heightCm].every(n => Number.isFinite(n) && n > 0 && n <= 500))
        problem('اندازهٔ چاپ را به سانتی‌متر وارد کن.');
      const p = {
        id: productId,
        type,
        name: cleanText(body.name, 120),
        subtitle: cleanText(body.subtitle, 180),
        description: cleanText(body.description, 6000),
        sizeGuide: cleanText(body.sizeGuide ?? current?.sizeGuide, 3000),
        care: cleanText(body.care ?? current?.care, 2000),
        shippingNote: cleanText(body.shippingNote ?? current?.shippingNote, 2000),
        ...(frame ? { includedPrint: {widthCm: frame.widthCm, heightCm: frame.heightCm, fit: 'contain', includedInPrice: true} } : {}),
        seoTitle: cleanText(body.seoTitle ?? current?.seoTitle, 100),
        seoDescription: cleanText(body.seoDescription ?? current?.seoDescription, 200),
        category: body.category,
        featured: type === 'ready' && (body.featured ?? current?.featured ?? true),
        homePosition: body.homePosition ?? current?.homePosition ?? 0,
        price: body.price,
        image: productImage(body.image),
        badge: cleanText(body.badge, 50),
        color: /^#[a-fA-F0-9]{6}$/.test(body.color || '') ? body.color : '#eee5f7',
        status: body.status,
        ...(type === 'custom' ? { kind } : {}),
      };
      if (
        !p.name ||
        typeof p.category !== 'string' ||
        typeof p.featured !== 'boolean' ||
        !integer(p.homePosition, 0, 9999) ||
        !integer(p.price, 1000, 100_000_000) ||
        !['active', 'draft', 'archived'].includes(p.status) ||
        !['ready', 'custom'].includes(type) ||
        (type === 'custom' && (!Object.hasOwn(models, kind) || productId !== 'blank-' + kind))
      )
        problem('نام، دسته‌بندی، قیمت، نوع یا وضعیت محصول معتبر نیست.');
      const [category] = await this.db
        .select({ id: t.categories.id, published: t.categories.published })
        .from(t.categories)
        .where(eq(t.categories.id, p.category));
      if (!category) problem('دسته‌بندی پیدا نشد. فهرست دسته‌ها را تازه کن.', 409);
      const publishing = !current || current.status !== 'active' || current.category !== p.category;
      if (publishing && type === 'ready' && p.status === 'active' && !category.published)
        problem('برای انتشار محصول، دسته‌ای منتشرشده انتخاب کن یا این دسته را منتشر کن.', 409);
      if (!Array.isArray(body.variants) || !body.variants.length || body.variants.length > 100)
        problem('حداقل یک تنوع و حداکثر ۱۰۰ تنوع محصول تعریف کن.');
      const keys = new Set(),
        skus = new Set();
      const variants = body.variants.map((v) => {
        if (!v || typeof v !== 'object') problem('اطلاعات تنوع معتبر نیست.');
        const key = `${v.size}:${v.colorId}`,
          sku = cleanText(v.sku, 100);
        if (
          keys.has(key) ||
          skus.has(sku) ||
          !sku ||
          typeof v.size !== 'string' || !v.size.trim() || v.size.length > 30 || v.size !== v.size.trim() ||
          !/^[a-z0-9-]{1,40}$/.test(v.colorId || '') ||
          !cleanText(v.colorName, 60) ||
          !/^#[a-fA-F0-9]{6}$/.test(v.colorHex || '') ||
          !integer(v.stock, 0, 1_000_000) ||
          (v.price !== null && v.price !== undefined && !integer(v.price, 1000, 100_000_000))
        )
          problem('رنگ، سایز، کد کالا، قیمت یا موجودی تنوع معتبر نیست.');
        keys.add(key);
        skus.add(sku);
        return { ...v, sku, colorName: cleanText(v.colorName, 60), price: v.price ?? null };
      });

      if (!current)
        await this.db.insert(t.products).values({ id: productId, payload: p, updated_at: Date.now() });
      else await this.updateProduct(p);
      const kept = new Set();
      for (const v of variants) {
        const sameOptions = current?.variants.find((row) => row.size === v.size && row.colorId === v.colorId);
        const existing = v.id ? current?.variants.find((row) => row.id === v.id) : sameOptions;
        if ((v.id && !existing) || (existing && kept.has(existing.id)))
          problem('شناسهٔ تنوع معتبر نیست. محصول را دوباره باز کن.', 409);
        if (existing && sameOptions?.id !== existing.id) {
          if (sameOptions) problem('ترکیب رنگ و سایز قبلاً ثبت شده است.', 409);
          // Payments and external settlements debit inventory by variant ID, including on retries.
          const [linked] = await this.db.select({id:t.orders.id}).from(t.orders)
            .where(sql`${t.orders.payload}->'items' @> ${JSON.stringify([{variantId:existing.id}])}::jsonb`).limit(1);
          if (existing.reserved || linked)
            problem('این تنوع در سفارش ثبت شده است. برای سایز یا شناسهٔ رنگ جدید، تنوع تازه بساز و قبلی را غیرفعال کن.', 409);
        }
        const [collision] = await this.db
          .select({ id: t.variants.id })
          .from(t.variants)
          .where(eq(t.variants.sku, v.sku));
        if (collision && collision.id !== existing?.id) problem('کد کالا تکراری است.', 409);
        if (existing && v.version !== existing.version)
          problem('موجودی این تنوع تغییر کرده؛ محصول را دوباره دریافت کن.', 409);
        const variantId = existing?.id || randomUUID(),
          reserved = existing?.reserved || 0;
        if (v.stock < reserved) problem(`موجودی نمی‌تواند از ${reserved} عدد رزروشده کمتر باشد.`, 409);
        const values = {
          sku: v.sku,
          size: v.size,
          color_id: v.colorId,
          color_name: v.colorName,
          color_hex: v.colorHex,
          stock: v.stock,
          price: v.price,
          active: v.active === false ? 0 : 1,
        };
        if (existing)
          await this.db
            .update(t.variants)
            .set({ ...values, version: sql`version+1` })
            .where(eq(t.variants.id, variantId));
        else
          await this.db
            .insert(t.variants)
            .values({ ...values, id: variantId, product_id: productId });
        const delta = v.stock - (existing?.stock || 0);
        if (delta) await this.ledger(variantId, delta, 'admin_adjustment', actor);
        kept.add(variantId);
      }
      for (const v of current?.variants || [])
        if (!kept.has(v.id)) {
          if (v.reserved > 0)
            problem('تنوع رزروشده را نمی‌توان حذف کرد؛ بعد از پایان پرداخت دوباره تلاش کن.', 409);
          await this.db
            .update(t.variants)
            .set({ active: 0, version: sql`version+1` })
            .where(eq(t.variants.id, v.id));
        }
      await this.audit(actor, current ? 'product.update' : 'product.create', productId, { name: p.name });
      return this.product(productId, { admin: true });
    });
  }
  async getOrder(id) {
    const [row] = await this.db.select().from(t.orders).where(eq(t.orders.id, id));
    return row?.payload ?? null;
  }
  async orderByKey(key) {
    const [row] = await this.db.select().from(t.orders).where(eq(t.orders.request_key, key));
    return row;
  }
  async insertOrder(order, key, hash) {
    await this.db.insert(t.orders).values({
      id: order.id,
      customer_id: order.customerId,
      request_key: key,
      request_hash: hash,
      payload: order,
      status: order.status,
      created_at: Date.now(),
    });
  }
  async saveOrder(order) {
    await this.db
      .update(t.orders)
      .set({ payload: order, status: order.status })
      .where(eq(t.orders.id, order.id));
  }
  async payments(orderId) {
    return this.db
      .select()
      .from(t.payments)
      .where(eq(t.payments.order_id, orderId))
      .orderBy(desc(t.payments.created_at));
  }
  async receipt(order, payments) {
    return {
      ...order,
      payments: (payments ?? (await this.payments(order.id))).map((p) => ({
        id: p.id,
        provider: p.provider,
        status: p.status,
        amountToman: p.amount,
        reference: p.reference,
        expiresAt: p.expires_at,
        createdAt: p.created_at,
        error: p.error,
      })),
    };
  }
  async orders(customerId) {
    const orders = await this.db
      .select()
      .from(t.orders)
      .where(customerId ? eq(t.orders.customer_id, customerId) : undefined)
      .orderBy(desc(t.orders.created_at));
    if (!orders.length) return [];
    const payments = await this.db
      .select()
      .from(t.payments)
      .where(
        inArray(
          t.payments.order_id,
          orders.map((o) => o.id),
        ),
      )
      .orderBy(desc(t.payments.created_at));
    const grouped = Map.groupBy(payments, (p) => p.order_id);
    return Promise.all(orders.map((o) => this.receipt(o.payload, grouped.get(o.id) || [])));
  }
  async hasClaim(type, id, customerId) {
    const [row] = await this.db
      .select()
      .from(t.claims)
      .where(
        and(
          eq(t.claims.resource_type, type),
          eq(t.claims.resource_id, id),
          customerId ? eq(t.claims.customer_id, customerId) : undefined,
        ),
      )
      .limit(1);
    return !!row;
  }
  async claimed(type, id, customerId) {
    return !!customerId && this.hasClaim(type, id, customerId);
  }
  async claim(type, id, customerId) {
    await this.db
      .insert(t.claims)
      .values({ resource_type: type, resource_id: id, customer_id: customerId })
      .onConflictDoNothing();
  }
  async isAdmin(phone) {
    return !!(await this.db.select().from(t.administrators).where(eq(t.administrators.phone, phone)))[0];
  }
  async addAdmin(phone) {
    await this.db
      .insert(t.administrators)
      .values({ phone: phoneNumber(phone), created_at: Date.now() })
      .onConflictDoNothing();
  }
  close() {
    return this.connection.pool.end();
  }
}

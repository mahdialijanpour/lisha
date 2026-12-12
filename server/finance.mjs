import { eq, sql } from 'drizzle-orm';
import { expenses as costs, customers, variants, products } from './db/schema.js';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { problem, integer, cleanText, phoneNumber } from './commerce-store.mjs';

const calendar = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', {
  timeZone: 'Asia/Tehran',
  year: 'numeric',
  month: '2-digit',
});
export function monthKey(value = new Date()) {
  const parts = calendar.formatToParts(new Date(value));
  return `${parts.find((p) => p.type === 'year').value}-${parts.find((p) => p.type === 'month').value}`;
}
const today = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
function dated(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) problem('تاریخ معتبر وارد کن.');
  const date = new Date(`${value}T12:00:00+03:30`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value)
    problem('تاریخ معتبر وارد کن.');
  return date.toISOString();
}
function requestKey(body, actor) {
  if (!/^[a-zA-Z0-9-]{12,80}$/.test(body.idempotencyKey || '')) problem('شناسهٔ ثبت معتبر نیست.');
  return createHash('sha256').update(`${actor}:${body.idempotencyKey}`).digest('hex');
}
const hash = (body) => createHash('sha256').update(JSON.stringify(body)).digest('hex');
export const expenseCategories = {
  inventory: 'خرید اجناس',
  printing: 'چاپ و تولید',
  packaging: 'بسته‌بندی',
  rent: 'اجاره',
  salary: 'حقوق',
  marketing: 'تبلیغات',
  shipping: 'ارسال پرداختی فروشگاه',
  refund: 'بازگشت وجه',
  other: 'سایر هزینه‌ها',
};
export const salesChannels = { instagram: 'اینستاگرام', in_person: 'حضوری', phone: 'تلفنی', other: 'سایر' };
export async function financeReport(store, month) {
  const currentMonth = monthKey();
  month = month || currentMonth;
  if (month !== 'all' && !/^1[345]\d{2}-(0[1-9]|1[0-2])$/.test(month)) problem('ماه گزارش معتبر نیست.');
  const expenses = (await store.db.select().from(costs)).map((r) => ({ ...r.payload, version: r.version }));
  const sales = (await store.orders())
    .filter((o) => o.paymentStatus === 'paid')
    .map((o) => ({
      id: o.id,
      date: o.paidAt || o.createdAt,
      customer: o.customer.name,
      channel: o.source?.channel || 'website',
      amount: o.totals.productsTotal ?? o.totals.baseProducts + (o.totals.printingSurcharge || 0),
      shipping: o.totals.shipping || 0,
      total: o.paidAmountToman ?? o.totals.finalTotal,
      reference: o.paymentReference || '',
      needsAttention: !!o.refundRequired,
    }));
  const months = [
    ...new Set([
      currentMonth,
      ...sales.map((s) => monthKey(s.date)),
      ...expenses.map((e) => monthKey(e.date)),
    ]),
  ]
    .sort()
    .reverse();
  const matches = (date, selection) => selection === 'all' || monthKey(date) === selection;
  const summarize = (selection) => {
    const paid = sales.filter((s) => matches(s.date, selection)),
      costs = expenses.filter((e) => !e.voided && matches(e.date, selection)),
      revenue = paid.reduce((n, s) => n + s.amount, 0),
      spending = costs.reduce((n, e) => n + e.amount, 0);
    return {
      sales: revenue,
      expenses: spending,
      balance: revenue - spending,
      saleCount: paid.length,
      shippingCollected: paid.reduce((n, s) => n + s.shipping, 0),
      needsAttention: paid.filter((s) => s.needsAttention).length,
    };
  };
  return {
    month,
    currentMonth,
    months,
    summary: summarize(month),
    currentSummary: summarize(currentMonth),
    sales: sales.filter((s) => matches(s.date, month)).sort((a, b) => b.date.localeCompare(a.date)),
    expenses: expenses.filter((e) => matches(e.date, month)).sort((a, b) => b.date.localeCompare(a.date)),
    categories: expenseCategories,
    channels: salesChannels,
    currency: 'IRT',
  };
}
export function saveExpense(store, body, actor, id) {
  return store.transaction(async () => {
    const existing = id && (await store.db.select().from(costs).where(eq(costs.id, id)))[0];
    if (id && !existing) problem('هزینه پیدا نشد.', 404);
    const key = id ? existing.request_key : requestKey(body, actor),
      digest = hash(body);
    const prior = !id && (await store.db.select().from(costs).where(eq(costs.request_key, key)))[0];
    if (prior) {
      if (prior.request_hash !== digest) problem('شناسهٔ ثبت تکراری با اطلاعات متفاوت است.', 409);
      return { ...prior.payload, version: prior.version };
    }
    if (existing && body.version !== existing.version)
      problem('هزینه هم‌زمان تغییر کرده؛ دوباره دریافت کن.', 409);
    const old = existing ? existing.payload : null;
    if (
      !integer(body.amount, 1, 99_000_000_000) ||
      !Object.hasOwn(expenseCategories, body.category) ||
      cleanText(body.title, 160).length < 2
    )
      problem('عنوان، دسته و مبلغ هزینه را کامل وارد کن.');
    const expense = {
      id: id || randomUUID(),
      title: cleanText(body.title, 160),
      category: body.category,
      amount: body.amount,
      date: dated(body.date),
      note: cleanText(body.note, 2000),
      createdAt: old?.createdAt || new Date().toISOString(),
      createdBy: old?.createdBy || actor,
      updatedBy: actor,
      voided: body.voided === true,
    };
    if (existing)
      await store.db
        .update(costs)
        .set({ payload: expense, version: sql`version+1` })
        .where(eq(costs.id, id));
    else
      await store.db
        .insert(costs)
        .values({ id: expense.id, payload: expense, request_key: key, request_hash: digest });
    await store.audit(actor, existing ? 'expense.update' : 'expense.create', expense.id, {
      before: old,
      after: expense,
    });
    return { ...expense, version: existing ? existing.version + 1 : 1 };
  });
}
async function adjustInventory(store, order, actor) {
  if (!order.source.adjustStock || order.source.inventoryAdjusted) return;
  const counts = new Map();
  for (const i of order.items) {
    if (!i.variantId) problem('برای کسر موجودی، محصول و تنوع کاتالوگ را انتخاب کن.');
    counts.set(i.variantId, (counts.get(i.variantId) || 0) + i.qty);
  }
  for (const [id, qty] of counts) {
    const [v] = await store.db.select().from(variants).where(eq(variants.id, id));
    if (!v?.active || v.stock - (await store.reserved(id)) < qty)
      problem('موجودی آزاد یکی از رنگ‌ها یا سایزها کافی نیست.', 409);
    await store.db
      .update(variants)
      .set({ stock: sql`stock-${qty}`, version: sql`version+1` })
      .where(eq(variants.id, id));
    await store.db
      .update(products)
      .set({ version: sql`version+1`, updated_at: Date.now() })
      .where(eq(products.id, v.product_id));
    await store.ledger(id, -qty, `external-sale:${order.id}`, actor);
  }
  order.source.inventoryAdjusted = true;
}
export async function settleExternal(store, order, body, actor) {
  if (order.source?.type !== 'external' || order.status === 'cancelled')
    problem('این سفارش فروش خارج از سایت نیست.', 409);
  if (order.paymentStatus === 'paid') return order;
  if (!['transfer', 'cash', 'pos', 'other'].includes(body.paymentMethod))
    problem('روش دریافت وجه را مشخص کن.');
  await adjustInventory(store, order, actor);
  order.paymentStatus = 'paid';
  order.status = 'paid';
  order.paidAt = dated(body.date || today());
  order.paidAmountToman = order.totals.finalTotal;
  order.paymentReference = cleanText(body.reference, 120) || 'ثبت دستی مدیر';
  order.manualSettlement = {
    method: body.paymentMethod,
    recordedBy: actor,
    recordedAt: new Date().toISOString(),
  };
  return order;
}
export function createExternalOrder(store, body, actor) {
  return store.transaction(async () => {
    const key = requestKey(body, actor),
      digest = hash(body),
      prior = await store.orderByKey(key);
    if (prior) {
      if (prior.request_hash !== digest) problem('شناسهٔ ثبت تکراری با اطلاعات متفاوت است.', 409);
      return store.receipt(prior.payload);
    }
    const name = cleanText(body.customer?.name, 80),
      phone = phoneNumber(body.customer?.phone);
    if (
      name.length < 3 ||
      !Object.hasOwn(salesChannels, body.channel) ||
      !Array.isArray(body.items) ||
      body.items.length < 1 ||
      body.items.length > 30 ||
      typeof body.adjustStock !== 'boolean' ||
      typeof body.paid !== 'boolean'
    )
      problem('مشخصات مشتری، کانال و محصول‌ها را کامل کن.');
    const catalog = new Map((await store.products(true)).map((p) => [p.id, p]));
    const items = body.items.map((i, index) => {
      if (!i || !integer(i.qty, 1, 1000) || !integer(i.unitPrice, 1, 1_000_000_000))
        problem('تعداد و قیمت هر محصول باید عدد صحیح مثبت باشد.');
      let product, variant;
      if (i.productId) {
        product = catalog.get(i.productId);
        variant = product?.variants.find((v) => v.id === i.variantId);
        if (!product || !variant) problem('محصول یا رنگ و سایز انتخابی پیدا نشد.');
      }
      const title = product?.name || cleanText(i.name, 120);
      if (title.length < 2) problem('نام محصول را بنویس.');
      return {
        line: index + 1,
        productId: product?.id || null,
        variantId: variant?.id || null,
        sku: variant?.sku || 'EXTERNAL',
        name: title,
        qty: i.qty,
        unitPrice: i.unitPrice,
        size: variant?.size || cleanText(i.size, 30) || '—',
        color: {
          id: variant?.colorId || 'other',
          name: variant?.colorName || cleanText(i.color, 50) || '—',
          hex: variant?.colorHex || '#eee5f7',
        },
        image: product?.image || null,
        currency: 'IRT',
        ...(product?.includedPrint ? { includedPrint: product.includedPrint } : {}),
      };
    });
    const total = items.reduce((n, i) => n + i.qty * i.unitPrice, 0);
    if (!integer(total, 1, 99_000_000_000)) problem('مبلغ کل فروش معتبر نیست.');
    if (body.adjustStock && items.some((i) => !i.variantId))
      problem('برای محصول آزاد، گزینهٔ کسر موجودی را بردار.');
    await store.db
      .insert(customers)
      .values({ id: randomUUID(), phone, name, created_at: Date.now() })
      .onConflictDoNothing();
    const [customer] = await store.db.select().from(customers).where(eq(customers.phone, phone));
    const id = `LC-${randomBytes(8).toString('hex').toUpperCase()}`,
      order = {
        id,
        customerId: customer.id,
        printTicketUrl: `/api/orders/${id}/print`,
        schemaVersion: 3,
        createdAt: new Date().toISOString(),
        orderDate: dated(body.date),
        status: 'pending_manual_payment',
        paymentStatus: 'not_paid',
        productionApproved: true,
        source: {
          type: 'external',
          channel: body.channel,
          externalReference: cleanText(body.externalReference, 120),
          adjustStock: body.adjustStock,
          inventoryAdjusted: false,
          recordedBy: actor,
        },
        customer: {
          name,
          phone,
          note: cleanText(body.note, 2000),
          address: cleanText(body.address, 600)
            ? { province: '', city: '', street: cleanText(body.address, 600), postalCode: '' }
            : null,
        },
        items,
        shippingPolicy: { mode: 'recipient', payer: 'customer', collectedBy: 'carrier' },
        totals: {
          baseProducts: total,
          printingSurcharge: 0,
          productsTotal: total,
          shipping: 0,
          finalTotal: total,
          currency: 'IRT',
        },
        production: { method: 'external_order', approvalRequired: false },
      };
    if (body.paid) await settleExternal(store, order, { ...body, date: body.date }, actor);
    await store.insertOrder(order, key, digest);
    await store.audit(actor, 'order.external.create', id, { total, channel: body.channel, paid: body.paid });
    return store.receipt(order);
  });
}

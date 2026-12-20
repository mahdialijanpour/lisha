import { randomBytes, createHash } from 'node:crypto';
import path from 'node:path';
import { problem, integer, cleanText, phoneNumber } from './commerce-store.mjs';
import { models, slotIds, productionPlacement, specVersion, calibration } from '../shared/print-spec.js';
import { validPricing, rateKeys, designPrice } from '../shared/pricing.js';
import { eq, and, inArray } from 'drizzle-orm';
import { categories, media, payments as paymentRows } from './db/schema.js';
import { settleExternal } from './finance.mjs';
const sha = (v) => createHash('sha256').update(v).digest('hex');
function validOffsets(offsets) {
  const record = (v) => v && typeof v === 'object' && !Array.isArray(v);
  return record(offsets) && Object.entries(offsets).every(([kind, points]) =>
    Object.hasOwn(models, kind) && record(points) && Object.entries(points).every(([id, point]) =>
      slotIds(kind).includes(id) && record(point) && Object.keys(point).length === 2 &&
      [point.x, point.y].every(n => Number.isFinite(n) && Math.abs(n) <= 250)
    )
  );
}
const digits = (v) =>
  String(v || '')
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632));

export function createCommerceApi({ store, auth, payments }) {
  async function settings() {
    const mode = (await store.setting('shippingMode')) || 'recipient';
    const shippingPolicy = { mode, payer: 'customer', collectedBy: mode === 'fixed' ? 'store' : 'carrier' };
    const pricing = await store.setting('printPricing');
    return {
      pricing: validPricing(pricing) ? pricing : null,
      shippingPolicy,
      shippingFee: mode === 'recipient' ? 0 : await store.setting('shippingFee'),
      payment: payments.config(),
      loginMode: auth.sms.mode,
    };
  }
  async function quote(body, loadAsset) {
    const { pricing, shippingPolicy, shippingFee: shipping } = await settings();
    const items = [];
    const catalog = new Map((await store.products()).map((p) => [p.id, p]));
    for (const [index, item] of body.items.entries()) {
      if (!item || typeof item !== 'object') problem('اطلاعات محصول معتبر نیست.');
      if (!integer(item.qty, 1, 10)) problem('تعداد هر محصول باید بین ۱ تا ۱۰ باشد.');
      const p = catalog.get(item.custom ? `blank-${item.custom.kind}` : item.productId);
      if (!p || !!item.custom !== (p.type === 'custom')) problem('این محصول دیگر برای فروش موجود نیست.', 409);
      if (item.custom && !pricing) problem('تعرفهٔ چاپ در دسترس نیست. لطفاً بعداً دوباره بررسی کن.', 409);
      const matches = p.variants.filter(
        (v) =>
          v.size === item.size &&
          (!item.colorId || v.colorId === item.colorId) &&
          (!item.custom || v.colorId === item.custom.colorId),
      );
      const variant = item.variantId
        ? p.variants.find((v) => v.id === item.variantId)
        : matches.length === 1
          ? matches[0]
          : null;
      if (
        !variant ||
        (item.colorId && variant.colorId !== item.colorId) ||
        variant.size !== item.size ||
        (item.custom && variant.colorId !== item.custom.colorId) ||
        variant.available < item.qty
      )
        problem(`موجودی رنگ و سایز «${p.name}» کافی نیست.`, 409);
      const line = {
        line: index + 1,
        productId: p.id,
        variantId: variant.id,
        sku: variant.sku,
        name: p.name,
        qty: item.qty,
        size: variant.size,
        color: { id: variant.colorId, name: variant.colorName, hex: variant.colorHex },
        unitPrice: variant.price ?? p.price,
        image: p.image,
        currency: 'IRT',
        ...(p.includedPrint ? { includedPrint: p.includedPrint } : {}),
      };
      if (item.custom) {
        const c = item.custom;
        if (
          c.schemaVersion !== 3 ||
          !Array.isArray(c.placements) ||
          !c.placements.length ||
          c.placements.length > 16
        )
          problem('فایل اصلی و محل‌های چاپ را دوباره در طراح لباس انتخاب کن.');
        const used = new Set(),
          placements = [];
        for (const placement of c.placements) {
          if (!placement || !slotIds(c.kind).includes(placement.slotId) || used.has(placement.slotId))
            problem('محل چاپ نامعتبر یا تکراری است.');
          used.add(placement.slotId);
          const asset = await loadAsset(placement.assetId);
          if (!Number.isFinite(placement.widthCm) || placement.widthCm < 0.5)
            problem('عرض چاپ باید عدد مثبت به سانتی‌متر باشد.');
          const place = productionPlacement(placement.slotId, placement, asset, pricing.offsets?.[c.kind]);
          if (Math.abs(place.widthCm - placement.widthCm) > 0.015)
            problem('اندازهٔ چاپ از محدودهٔ این قسمت بزرگ‌تر است.');
          placements.push({
            ...place,
            sourceFile: path.posix.join('assets', asset.originalFile),
            previewFile: path.posix.join('assets', asset.previewFile),
          });
        }
        line.baseUnitPrice = line.unitPrice;
        line.pricing = designPrice(line.baseUnitPrice, placements, pricing);
        line.unitPrice = line.pricing.unitTotal;
        line.custom = {
          schemaVersion: 3,
          specVersion,
          kind: c.kind,
          model: { name: p.name, image: p.image, sku: variant.sku, price: line.baseUnitPrice },
          color: line.color,
          sizeGuide: p.sizeGuide || '',
          hoodDrawstrings: c.kind === 'hoodies' ? false : null,
          calibration: { ...calibration },
          note: cleanText(c.note, 1000),
          printCount: placements.length,
          placements,
          preview: {
            type: 'photo-overlay',
            views: [...new Set(placements.map((v) => v.view))].map((view) => ({
              view,
              basePhoto: `/assets/${c.kind}-${['right', 'left'].includes(view) ? 'side' : view}.png`,
              mirrorBaseOnly: view === 'left',
              placementIds: placements.filter((v) => v.view === view).map((v) => v.slotId),
            })),
          },
        };
      }
      items.push(line);
    }
    const counts = new Map();
    for (const item of items) {
      const p = catalog.get(item.productId),
        v = p?.variants.find((v) => v.id === item.variantId);
      counts.set(item.variantId, (counts.get(item.variantId) || 0) + item.qty);
      if (
        !v ||
        (v.price ?? p.price) !== (item.baseUnitPrice ?? item.unitPrice) ||
        v.available < counts.get(item.variantId)
      )
        problem('قیمت یا موجودی سبد تغییر کرده؛ دوباره بررسی کن.', 409);
    }
    if (
      !integer(
        items.reduce((n, i) => n + i.qty * i.unitPrice, 0),
        1000,
        99_000_000_000,
      )
    )
      problem('مبلغ سبد از محدودهٔ مجاز پرداخت بیشتر است.');

    const base = items.reduce((n, i) => n + i.qty * (i.baseUnitPrice ?? i.unitPrice), 0);
    const printing = items.reduce((n, i) => n + i.qty * (i.pricing?.printing || 0), 0);
    return {
      items,
      pricing,
      shippingPolicy,
      totals: {
        baseProducts: base,
        printingSurcharge: printing,
        productsTotal: base + printing,
        shipping,
        finalTotal: shipping === null ? null : base + printing + shipping,
        currency: 'IRT',
      },
    };
  }
  async function checkout(body, user, loadAsset) {
    return store.transaction(async () => {
      if (body.confirmed !== true || !/^[a-zA-Z0-9-]{12,80}$/.test(body.idempotencyKey || ''))
        problem('جزئیات سفارش و آدرس را تأیید کن.');
      const key = sha(`${user.id}:${body.idempotencyKey}`),
        requestHash = sha(JSON.stringify(body));
      const prior = await store.orderByKey(key);
      if (prior) {
        if (prior.request_hash !== requestHash)
          problem('شناسهٔ ارسال با اطلاعات متفاوت استفاده شده است.', 409);
        return store.receipt(prior.payload);
      }
      const input = body.customer || {},
        address = {
          province: cleanText(input.province, 60),
          city: cleanText(input.city, 60),
          street: cleanText(input.street, 600),
          postalCode: digits(input.postalCode),
        };
      const customer = {
        name: cleanText(input.name, 80),
        phone: phoneNumber(input.phone || user.phone),
        accountPhone: user.phone,
        note: cleanText(input.note, 1000),
        address,
      };
      if (
        customer.name.length < 3 ||
        !address.province ||
        !address.city ||
        address.street.length < 10 ||
        !/^\d{10}$/.test(address.postalCode)
      )
        problem('نام گیرنده، استان، شهر، آدرس کامل و کدپستی ده‌رقمی را وارد کن.');

      const { items, pricing, shippingPolicy, totals } = await quote(body, loadAsset);
      const id = `LC-${randomBytes(8).toString('hex').toUpperCase()}`;
      const custom = items.some((i) => i.custom);
      if (body.expectedProductsTotal !== undefined && body.expectedProductsTotal !== totals.productsTotal)
        problem('مبلغ سبد تغییر کرده؛ مبلغ تازه را بررسی کن و دوباره سفارش بده.', 409);
      if (body.expectedTotal !== undefined && body.expectedTotal !== totals.finalTotal)
        problem('هزینهٔ ارسال تغییر کرده؛ مبلغ تازه را دوباره بررسی کن.', 409);
      const order = {
        id,
        customerId: user.id,
        printTicketUrl: `/api/orders/${id}/print`,
        schemaVersion: 3,
        specVersion,
        createdAt: new Date().toISOString(),
        status: totals.shipping === null ? 'pending_review' : 'awaiting_payment',
        paymentStatus: 'not_paid',
        productionApproved: !custom,
        customer,
        customerConfirmedAt: new Date().toISOString(),
        items,
        shippingPolicy,
        pricingPolicy: pricing,
        totals,
        production: {
          measurementUnit: 'cm',
          approvalRequired: custom,
          method: custom ? 'to_be_confirmed' : 'ready_product',
          calibration: { ...calibration },
        },
      };

      await store.insertOrder(order, key, requestHash);
      await store.audit(user.id, 'order.create', id, { base: totals.baseProducts });
      return store.receipt(order);
    });
  }
  async function orderFor(id, user) {
    auth.require(user);
    const order = await store.getOrder(id);
    if (!order || (order.customerId !== user.id && user.role !== 'admin')) problem('سفارش پیدا نشد.', 404);
    return order;
  }
  async function changeProduct(id, b, user) {
    return store.transaction(async () => {
      const product = await store.product(id, { admin: true });
      if (!product) problem('محصول پیدا نشد.', 404);
      if (b.version !== product.version) problem('محصول تغییر کرده؛ فهرست را تازه کن.', 409);
      if (!['visibility', 'archive', 'restore', 'feature'].includes(b.action)) problem('عملیات معتبر نیست.');
      if (b.action === 'feature') {
        if (product.type !== 'ready' || product.status === 'archived')
          problem('فقط محصولات آماده را می‌توان در صفحهٔ اصلی نمایش داد.');
        product.featured = !product.featured;
        await store.updateProduct(product);
        await store.audit(user.id, 'product.feature', product.id, { featured: product.featured });
        return store.product(id, { admin: true });
      }
      if (b.action === 'archive' && product.variants.some((v) => v.reserved > 0))
        problem('این محصول رزرو پرداخت دارد؛ پس از پایان پرداخت دوباره اقدام کن.', 409);
      if (b.action === 'visibility' && product.status === 'archived')
        problem('ابتدا محصول حذف‌شده را بازیابی کن.', 409);
      if (b.action === 'visibility' && product.type === 'ready' && product.status === 'draft') {
        const [category] = await store.db.select({ published: categories.published })
          .from(categories).where(eq(categories.id, product.category));
        if (!category?.published)
          problem('برای انتشار محصول، اول دسته‌بندی آن را منتشر کن.', 409);
      }
      const previous = product.status;
      product.status =
        b.action === 'archive'
          ? 'archived'
          : b.action === 'restore'
            ? 'draft'
            : product.status === 'active'
              ? 'draft'
              : 'active';
      await store.updateProduct(product);
      await store.audit(user.id, `product.${b.action}`, product.id, {
        before: previous,
        after: product.status,
      });
      return store.product(id, { admin: true });
    });
  }
  async function saveMedia(b, user, decodeImage) {
    const { bytes, info } = decodeImage(b.image, 5 * 1024 * 1024),
      id = randomBytes(16).toString('hex'),
      file = `${id}.${info.extension}`;
    await store.transaction(async () => {
      await store.db.insert(media).values({ id, file, mime: info.mime, bytes, created_at: Date.now() });
      await store.audit(user.id, 'media.upload', id);
    });
    return { url: `/api/catalog/media/${id}` };
  }
  async function saveSettings(b, user) {
    await store.transaction(async () => {
      if (b.pricing) {
        const input = b.pricing;
        const previous = await store.setting('printPricing');
        const current = validPricing(previous) ? previous : null;
        if (input.version !== (current?.version ?? 0))
          problem('تعرفه هم‌زمان تغییر کرده؛ تنظیمات را دوباره دریافت کن.', 409);
        if (!validPricing(input)) problem('تعرفهٔ چاپ معتبر نیست.');
        const offsets = input.offsets ?? current?.offsets ?? {};
        if (!validOffsets(offsets)) problem('فاصله‌های چاپ را برای هر محل به‌صورت جفت عدد وارد کن.');
        const pricing = {
          mode: input.mode,
          ...Object.fromEntries(rateKeys.map(k => [k, input[k] ?? null])),
          offsets,
          version: (current?.version ?? 0) + 1,
        };
        await store.setSetting('printPricing', pricing);
        await store.audit(user.id, 'settings.print-pricing', 'printPricing', pricing);
      }
      if (b.shippingMode !== undefined) {
        if (!['recipient', 'fixed'].includes(b.shippingMode)) problem('روش ارسال معتبر نیست.');
        await store.setSetting('shippingMode', b.shippingMode);
        await store.audit(user.id, 'settings.shipping-mode', 'shippingMode', { mode: b.shippingMode });
      }
      if (b.shippingFee !== undefined) {
        if (!integer(b.shippingFee, 0, 100_000_000)) problem('هزینهٔ ارسال باید عدد صحیح به تومان باشد.');
        await store.setSetting('shippingFee', b.shippingFee);
        if (b.shippingMode === undefined) await store.setSetting('shippingMode', 'fixed');
        await store.audit(user.id, 'settings.shipping', 'shippingFee', { amount: b.shippingFee });
      }
    });
    return settings();
  }
  async function changeOrder(id, action, b, user) {
    return store.transaction(async () => {
      const order = await store.getOrder(id);
      if (!order) problem('سفارش پیدا نشد.', 404);
      const [active] = await store.db
        .select({ id: paymentRows.id })
        .from(paymentRows)
        .where(
          and(
            eq(paymentRows.order_id, id),
            inArray(paymentRows.status, ['creating', 'pending', 'verifying', 'uncertain']),
          ),
        )
        .limit(1);
      if (action === 'settle') {
        await settleExternal(store, order, b, user.id);
      } else if (action === 'approve-production') {
        if (
          !order.items.some((i) => i.custom) ||
          order.productionApproved ||
          !['awaiting_payment', 'paid'].includes(order.status)
        )
          problem('تأیید تولید برای این سفارش مجاز نیست.', 409);
        if (b.productionApproved !== true || !cleanText(b.productionNote, 2000))
          problem('جزئیات بررسی تولید را وارد کن.');
        order.productionApproved = true;
        order.production = {
          ...order.production,
          approvedAt: new Date().toISOString(),
          approvedBy: user.id,
          approvalNote: cleanText(b.productionNote, 2000),
        };
      } else if (action === 'quote') {
        if (
          order.paymentStatus === 'paid' ||
          active ||
          !['pending_review', 'awaiting_payment'].includes(order.status)
        )
          problem('امکان تغییر هزینهٔ این سفارش وجود ندارد.', 409);
        if (!integer(b.printingSurcharge, 0, 100_000_000) || !integer(b.shipping, 0, 100_000_000))
          problem('هزینهٔ چاپ و ارسال باید عدد صحیح به تومان باشد.');
        if (order.pricingPolicy && b.printingSurcharge !== order.totals.printingSurcharge)
          problem('هزینهٔ چاپ این سفارش از تعرفهٔ ثبت‌شده محاسبه شده و قابل تغییر نیست.', 409);
        if (
          order.items.some((i) => i.custom) &&
          (b.productionApproved !== true || !cleanText(b.productionNote, 2000))
        )
          problem('روش چاپ، ابعاد واقعی و قابلیت اجرا را بررسی و توضیح تأیید تولید را ثبت کن.');
        if (order.shippingPolicy?.mode === 'recipient' && b.shipping !== 0)
          problem('هزینهٔ ارسال این سفارش مستقیماً به حمل‌کننده پرداخت می‌شود.');
        order.totals = {
          ...order.totals,
          printingSurcharge: b.printingSurcharge,
          shipping: b.shipping,
          finalTotal: order.totals.baseProducts + b.printingSurcharge + b.shipping,
        };
        order.productionApproved = true;
        order.production = {
          ...order.production,
          approvedAt: new Date().toISOString(),
          approvedBy: user.id,
          approvalNote: cleanText(b.productionNote, 2000),
        };
        order.status = 'awaiting_payment';
      } else if (action === 'cancel') {
        if (order.paymentStatus === 'paid' || active)
          problem('سفارش پرداخت‌شده یا پرداخت در حال بررسی را نمی‌توان لغو کرد.', 409);
        order.status = 'cancelled';
        order.cancellationNote = cleanText(b.note, 1000);
      } else {
        if (order.items.some((i) => i.custom) && !order.productionApproved)
          problem('پیش از آماده‌سازی، فایل‌ها و اجرای چاپ را تأیید کن.', 409);
        if (order.paymentStatus !== 'paid' || order.refundRequired)
          problem('ابتدا پرداخت موفق و وضعیت موجودی باید تأیید شده باشد.', 409);
        const allowed = { paid: ['processing'], processing: ['shipped'], shipped: ['completed'] };
        if (!allowed[order.status]?.includes(b.status)) problem('تغییر وضعیت سفارش معتبر نیست.', 409);
        if (b.status === 'shipped' && !cleanText(b.trackingCode, 100))
          problem('کد پیگیری مرسوله را وارد کن.');
        order.status = b.status;
        if (b.trackingCode) order.trackingCode = cleanText(b.trackingCode, 100);
        order.updatedAt = new Date().toISOString();
      }

      await store.saveOrder(order);
      await store.audit(user.id, `order.${action}`, order.id, { status: order.status, totals: order.totals });
      return store.receipt(order);
    });
  }
  return {
    settings,
    quote,
    checkout,
    orderFor,
    changeProduct,
    saveMedia,
    saveSettings,
    changeOrder,
  };
}

import path from 'node:path';
import { randomBytes, createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { TRPCError } from '@trpc/server';
import { getHTTPStatusCodeFromError } from '@trpc/server/http';
import { media } from './db/schema.js';
import { CommerceStore, problem as fail } from './commerce-store.mjs';
import { CustomerAuth, smsTransport, appendCookie } from './customer-auth.mjs';
import { Payments, zarinpalGateway } from './payment.mjs';
import { printTicket } from './print-ticket.mjs';
import { createCommerceApi } from './commerce-api.mjs';
import { printFiles } from './print-files.mjs';
import { appRouter } from './router.mjs';
export { imageInfo } from './print-files.mjs';

async function jsonBody(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))
    fail('درخواست باید JSON باشد.', 415);
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 16 * 1024 * 1024) fail('حجم درخواست بیش از حد مجاز است.', 413);
    chunks.push(chunk);
  }
  let parsed;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    fail('ساختار درخواست معتبر نیست.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) fail('ساختار درخواست معتبر نیست.');
  return parsed;
}

export async function createPrintApi({
  dataDir = path.resolve('data'),
  development = false,
  env = process.env,
  sms,
  gateway,
  connection,
} = {}) {
  const store = await new CommerceStore(dataDir, connection).initialize();
  const auth = new CustomerAuth(store, {
    sms: sms || smsTransport({ dataDir, development, env }),
    secureCookie: env.LISHA_PUBLIC_URL?.startsWith('https://'),
  });
  const payments = new Payments(
    store,
    auth.sms.mode === 'demo'
      ? { provider: 'zarinpal', available: false }
      : gateway || zarinpalGateway({ env }),
  );
  const commerce = createCommerceApi({ store, auth, payments });
  const files = printFiles(store);
  async function context({ req, res }) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const origin = req.headers.origin;
    if (req.method === 'POST' && origin) {
      let host;
      try {
        host = new URL(origin).host;
      } catch {
        throw new TRPCError({ code: 'FORBIDDEN' });
      }
      if (host !== req.headers.host)
        throw new TRPCError({ code: 'FORBIDDEN', message: 'ارسال درخواست از این مبدأ مجاز نیست.' });
    }
    let token = /(?:^|;\s*)lisha_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
    if (!token) {
      token = randomBytes(32).toString('hex');
      // Parallel public queries must not overwrite the cookie that owns a new upload.
      if (req.method === 'POST' || /^\/api\/(?:auth\/session|trpc\/auth\.session)(?:[?\/]|$)/.test(req.url))
        appendCookie(
          res,
          `lisha_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000${req.socket.encrypted || env.LISHA_PUBLIC_URL?.startsWith('https://') ? '; Secure' : ''}`,
        );
    }
    const owner = createHash('sha256').update(token).digest('hex'),
      user = await auth.identity(req);
    return {
      store,
      auth,
      commerce,
      payments,
      files,
      owner,
      user,
      req,
      res,
      loadAsset: (id) => files.loadAsset(id, owner, user),
    };
  }
  // Historical REST clients and durable download URLs share the same tRPC procedures.
  async function api(req, res) {
    const url = new URL(req.url, 'http://local'),
      p = url.pathname.replace(/\/$/, '');
    const send = async (value, status = 200) => {
      const data = await value;
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(data));
    };
    try {
      if (!['GET', 'POST'].includes(req.method)) fail('این روش پشتیبانی نمی‌شود.', 405);
      const ctx = await context({ req, res });
      const caller = appRouter.createCaller(ctx);
      const post = req.method === 'POST';
      const b = post ? await jsonBody(req) : undefined;
      if (!post) {
        const queries = {
          '/api/health': caller.health,
          '/api/catalog': caller.catalog,
          '/api/auth/session': caller.auth.session,
          '/api/favorites': caller.favorites.list,
          '/api/customer/reviews': caller.reviews.mine,
          '/api/reviews': caller.reviews.buyers,
          '/api/orders': caller.orders.list,
          '/api/admin/products': caller.admin.products,
          '/api/admin/settings': caller.admin.settings,
          '/api/admin/orders': caller.admin.orders,
          '/api/admin/inventory-log': caller.admin.inventory,
        };
        if (queries[p]) return await send(queries[p]());
        if (p === '/api/admin/finance')
          return await send(caller.admin.finance(url.searchParams.get('month')));
        if (p === '/api/payments/callback') {
          const id = await payments.callback(url.searchParams);
          res.writeHead(303, { Location: `/payment-result/?order=${encodeURIComponent(id)}` });
          return res.end();
        }
        const asset = /^\/api\/print-assets\/([a-f0-9]{32})\/(original|preview)$/.exec(p);
        if (asset) return await files.download(asset[1], asset[2], ctx.owner, ctx.user, res);
        const photo = /^\/api\/catalog\/media\/([a-f0-9]{32})$/.exec(p);
        if (photo) {
          const [m] = await store.db.select({ bytes: media.bytes, mime: media.mime })
            .from(media).where(eq(media.id, photo[1]));
          if (!m?.bytes) fail('تصویر پیدا نشد.', 404);
          res.writeHead(200, {
            'Content-Type': m.mime,
            'Cache-Control': 'public, max-age=31536000, immutable',
          });
          return res.end(m.bytes);
        }
        const order = /^\/api\/orders\/(L[CS]-[A-F0-9]{16})(\/print)?$/.exec(p);
        if (order) {
          const receipt = await caller.orders.detail(order[1]);
          if (!order[2]) return await send(receipt);
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Security-Policy':
              "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
          });
          return res.end(printTicket(receipt));
        }
      } else {
        const mutations = {
          '/api/cart/quote': caller.quote,
          '/api/favorites': caller.favorites.save,
          '/api/auth/request': caller.auth.request,
          '/api/auth/verify': caller.auth.verify,
          '/api/auth/demo': caller.auth.demo,
          '/api/auth/admin/request': caller.auth.admin.request,
          '/api/auth/admin/verify': caller.auth.admin.verify,
          '/api/auth/admin/demo': caller.auth.admin.demo,
          '/api/auth/logout': caller.auth.logout,
          '/api/auth/profile': caller.auth.profile,
          '/api/admin/settings': caller.admin.saveSettings,
        };
        if (mutations[p]) return await send(mutations[p](b));
        const create = {
          '/api/checkout': caller.checkout,
          '/api/orders': caller.orders.legacyCreate,
          '/api/print-assets': caller.upload,
          '/api/admin/media': caller.admin.media,
          '/api/admin/external-orders': caller.admin.externalOrder,
        };
        if (create[p]) return await send(create[p](b), 201);
        const payment = /^\/api\/orders\/(LC-[A-F0-9]{16})\/(pay|retry-payment)$/.exec(p);
        if (payment)
          return await send(
            payment[2] === 'pay'
              ? caller.orders.pay({ ...b, id: payment[1] })
              : caller.orders.retry(payment[1]),
          );
        const expense = /^\/api\/admin\/expenses(?:\/([a-f0-9-]{36}))?$/.exec(p);
        if (expense)
          return await send(caller.admin.saveExpense({ id: expense[1], data: b }), expense[1] ? 200 : 201);
        const action =
          /^\/api\/admin\/(orders|external-orders)\/(LC-[A-F0-9]{16})\/(quote|approve-production|fulfill|cancel|settle)$/.exec(
            p,
          );
        if (action && (action[1] === 'external-orders') === (action[3] === 'settle'))
          return await send(caller.admin.changeOrder({ id: action[2], action: action[3], data: b }));
        const change = /^\/api\/admin\/products\/([a-z0-9-]+)\/action$/.exec(p);
        if (change) return await send(caller.admin.changeProduct({ ...b, id: change[1] }));
      }
      const product = /^\/api\/admin\/products(?:\/([a-z0-9-]+))?$/.exec(p);
      if (product)
        return await send(
          post ? caller.admin.saveProduct({ id: product[1], data: b }) : caller.admin.product(product[1]),
          product[1] ? 200 : 201,
        );
      const review = /^\/api\/products\/([a-z0-9-]+)\/reviews$/.exec(p);
      if (review)
        return await send(
          post ? caller.reviews.save({ ...b, productId: review[1] }) : caller.reviews.product(review[1]),
        );
      fail('مسیر پیدا نشد.', 404);
    } catch (error) {
      const status = error instanceof TRPCError ? getHTTPStatusCodeFromError(error) : error.status || 500;
      if (status === 500) console.error('API error:', error.cause?.code || error.name);
      const message =
        status === 500
          ? 'ذخیره روی سرور انجام نشد؛ دوباره تلاش کن.'
          : error.cause?.name === 'ZodError'
            ? 'اطلاعات واردشده معتبر نیست.'
            : error.message;
      await send({ error: message }, status);
    }
  }
  return Object.assign(api, {
    store,
    context,
    publicCatalog: () => appRouter.createCaller({ store, commerce }).catalog(),
    close: () => store.close(),
  });
}

export function getApi() {
  if (!globalThis.lishaApi) {
    globalThis.lishaApi = createPrintApi({
      dataDir: path.resolve(/*turbopackIgnore: true*/ process.env.LISHA_DATA_DIR || 'data'),
      development: process.env.NODE_ENV === 'development',
    }).catch((error) => {
      delete globalThis.lishaApi;
      throw error;
    });
  }
  return globalThis.lishaApi;
}

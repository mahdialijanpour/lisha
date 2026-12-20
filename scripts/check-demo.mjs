// Production smoke check: disposable data, no real payments or SMS.
import '../server/env.mjs';
import { createTRPCClient, httpLink } from '@trpc/client';
import { connect } from '../server/db/connection.mjs';
import { insertCatalogFixture } from '../tests/fixtures/catalog.mjs';
import { sql } from 'drizzle-orm';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
await readFile(path.join(root, '.next/BUILD_ID')).catch(() => {
  throw Error('Run npm run build before npm run demo:check.');
});
if (!process.env.TEST_DATABASE_URL || process.env.TEST_DATABASE_URL === process.env.DATABASE_URL)
  throw Error('Set a separate TEST_DATABASE_URL.');
const namespace = 'smoke_' + randomUUID().replaceAll('-', '');
const dataDir = await mkdtemp(path.join(os.tmpdir(), 'lisha-demo-check-'));
const env = {
  ...process.env,
  DATABASE_URL: process.env.TEST_DATABASE_URL,
  LISHA_DB_SCHEMA: namespace,
  NODE_ENV: 'production',
  HOST: '127.0.0.1',
  PORT: '0',
  LISHA_DATA_DIR: dataDir,
  LISHA_PUBLIC_URL: 'http://127.0.0.1',
  LISHA_DEMO_AUTH: 'true',
  LISHA_DEMO_ADMIN_PHONE: '09999990001',
  LISHA_DEMO_ADMIN_CODE: '735291',
  LISHA_DEMO_CUSTOMER_PHONE: '09999990002',
  LISHA_DEMO_CUSTOMER_CODE: '426815',
};
let running,
  initialized = false;
async function start() {
  execFileSync(process.execPath, ['scripts/migrate.mjs'], { cwd: root, env, windowsHide: true });
  if (!initialized) {
    const connection = connect(env.DATABASE_URL, namespace);
    try {
      for (const table of ['products', 'variants', 'categories', 'articles']) {
        const { rows } = await connection.pool.query('SELECT count(*)::int AS count FROM ' + table);
        assert.equal(rows[0].count, 0, 'Startup must not seed ' + table);
      }
      await insertCatalogFixture(connection, { stock: 2 });
      initialized = true;
    } finally {
      await connection.pool.end();
    }
  }
  const child = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', '0'],
    { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true },
  );
  const closed = new Promise((resolve) => child.once('close', resolve));
  running = { child, closed };
  return new Promise((resolve, reject) => {
    let output = '';
    const timeout = setTimeout(() => reject(Error('Production startup timed out.')), 30000);
    child.once('error', (e) => {
      clearTimeout(timeout);
      reject(e);
    });
    child.once('close', (code) => {
      clearTimeout(timeout);
      reject(Error(`Server stopped (${code}): ${output}`));
    });
    child.stderr.on('data', (bytes) => {
      output += bytes;
    });
    child.stdout.on('data', (bytes) => {
      output += bytes;
      const match = /127\.0\.0\.1:(\d+)/.exec(output);
      if (match && /Ready in/i.test(output)) {
        clearTimeout(timeout);
        resolve(`http://127.0.0.1:${match[1]}`);
      }
    });
  });
}
async function stop() {
  if (!running) return;
  const { child, closed } = running;
  running = null;
  child.kill();
  await closed;
}
function client(origin) {
  const cookies = new Map();
  async function request(url, options) {
    const headers = new Headers(options.headers);
    headers.set('Cookie', [...cookies].map(([k, v]) => k + '=' + v).join('; '));
    const response = await fetch(url, { ...options, headers, signal: AbortSignal.timeout(10000) });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(';'),
        equals = pair.indexOf('=');
      cookies.set(pair.slice(0, equals), pair.slice(equals + 1));
    }
    return response;
  }
  const trpc = createTRPCClient({ links: [httpLink({ url: origin + '/api/trpc', fetch: request })] });
  const rest = async (route, body, status = 200) => {
    const response = await request(origin + '/api' + route, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const result = await response.json();
    assert.equal(response.status, status, `${route}: ${JSON.stringify(result)}`);
    return result;
  };
  return Object.assign(rest, { trpc });
}
try {
  let origin = await start();
  const guest = client(origin),
    customer = client(origin),
    admin = client(origin);
  const catalog = await guest.trpc.catalog.query();
  assert.equal((await guest.trpc.health.query()).ok, true);
  await assert.rejects(guest.trpc.favorites.list.query(), (e) => e.data?.code === 'UNAUTHORIZED');
  await assert.rejects(guest.trpc.quote.mutate({ items: [] }), (e) => e.data?.code === 'BAD_REQUEST');
  assert.equal(catalog.loginMode, 'demo');
  assert.equal(catalog.payment.available, false);
  assert.ok(catalog.products.length > 0);
  assert.ok(catalog.products.every((p) => p.available > 0));
  for (const route of ['/', '/shop/', '/custom-print/', '/cart/', '/checkout/', '/my-account/', '/admin/']) {
    const response = await fetch(origin + route);
    assert.equal(response.status, 200, route);
    assert.match(response.headers.get('content-type'), /text\/html/);
  }
  for (const p of catalog.products) {
    const response = await fetch(origin + p.image);
    assert.equal(response.status, 200, p.image);
    assert.match(response.headers.get('content-type'), /^image\//);
  }
  await guest('/admin/products', undefined, 401);
  await guest('/favorites', undefined, 401);
  const customerLogin = await customer.trpc.auth.demo.mutate({
    phone: env.LISHA_DEMO_CUSTOMER_PHONE,
    code: env.LISHA_DEMO_CUSTOMER_CODE,
  });
  assert.equal(customerLogin.customer.role, 'customer');
  const adminLogin = await admin.trpc.auth.admin.demo.mutate({
    phone: env.LISHA_DEMO_ADMIN_PHONE,
    code: env.LISHA_DEMO_ADMIN_CODE,
  });
  assert.equal(adminLogin.customer.role, 'admin');
  await assert.rejects(customer.trpc.admin.products.query(), (e) => e.data?.code === 'FORBIDDEN');
  await customer('/admin/products', undefined, 403);
  await admin('/favorites', undefined, 403);
  const article = {
    id: 'fresh-news',
    title: 'خبرهای فروشگاه',
    tag: 'جدید',
    text: 'تجربهٔ خواندن نوشته از دیتابیس',
    published: false,
    position: 0,
    featured: true,
    image: '/assets/hero.webp',
  };
  await assert.rejects(guest.trpc.admin.content.query(), (e) => e.data?.code === 'UNAUTHORIZED');
  await assert.rejects(customer.trpc.admin.saveArticle.mutate(article), (e) => e.data?.code === 'FORBIDDEN');
  const draft = await admin.trpc.admin.saveArticle.mutate(article);
  assert.ok(!(await guest.trpc.catalog.query()).articles.some((a) => a.id === draft.id));
  const draftResponse = await fetch(origin + '/journal/' + draft.id + '/');
  // A route skeleton can start streaming before Next.js resolves notFound().
  assert.ok([200, 404].includes(draftResponse.status));
  const draftHtml = await draftResponse.text();
  assert.match(draftHtml, /<meta name="robots" content="noindex/);
  assert.ok(!draftHtml.includes(article.text));
  const crawl = async (path) => {
    const response = await fetch(origin + path, { headers: { 'User-Agent': 'Googlebot' } });
    assert.equal(response.status, 200, path);
    return response.text();
  };
  const map = await crawl('/sitemap.xml');
  assert.ok(!map.includes(draft.id));
  assert.ok(map.includes(env.LISHA_PUBLIC_URL + '/journal/care/'));
  assert.ok((await crawl('/robots.txt')).includes('Sitemap: ' + env.LISHA_PUBLIC_URL + '/sitemap.xml'));
  for (const path of [
    '/admin/',
    '/cart/',
    '/checkout/',
    '/my-account/',
    '/wishlist/',
    '/payment-result/',
    '/shop/?q=abc',
  ]) {
    assert.ok(!map.includes(path));
    assert.match(await crawl(path), /<meta name="robots" content="noindex/);
  }
  const post = await admin.trpc.admin.saveArticle.mutate({
    ...draft,
    published: true,
    seoTitle: 'خبرنامهٔ فروشگاه',
    seoDescription: 'جدیدترین مطالب لیشا',
  });
  assert.ok((await crawl('/sitemap.xml')).includes('/journal/' + post.id + '/'));
  const news = await crawl('/journal/' + post.id + '/');
  assert.ok(news.includes('<title>' + post.seoTitle + ' | لیشا</title>'));
  assert.ok(news.includes('<meta name="description" content="' + post.seoDescription + '"'));
  for (const guide of ['care', 'tote-days', 'your-print']) {
    const path = '/journal/' + guide + '/';
    const page = await crawl(path);
    assert.ok(page.includes('rel="canonical" href="' + env.LISHA_PUBLIC_URL + path + '"'));
    assert.ok(page.includes('"@type":"BlogPosting"') && page.includes('class="journal-outline"'));
    assert.ok((page.match(/<h2 id="section-/g) || []).length >= 4);
  }
  assert.ok((await guest.trpc.catalog.query()).articles.some((a) => a.id === post.id));
  assert.ok((await (await fetch(origin + '/journal/' + post.id + '/')).text()).includes(article.text));
  const html = await (await fetch(origin + '/')).text();
  assert.ok(html.includes('/journal/' + post.id + '/'));
  assert.ok(
    !html.includes('>طرح خودتو بساز ') &&
      !html.includes('custom-category') &&
      !html.includes('custom-banner'),
  );
  const category = await admin.trpc.admin.saveCategory.mutate({
    name: 'دستهٔ تازه',
    id: 'new-collection',
    image: article.image,
    tone: 'rose',
    published: true,
    position: 1,
    featured: true,
  });
  assert.equal((await fetch(origin + '/product-category/' + category.id + '/')).status, 200);
  assert.ok(!(await crawl('/sitemap.xml')).includes('/product-category/' + category.id + '/'));
  assert.ok((await guest.trpc.catalog.query()).categories.some((c) => c.id === category.id));
  const product = catalog.products.find((p) => p.type === 'ready'),
    variant = product.variants.find((v) => v.available > 0);
  assert.ok(product && variant);
  const productPath = '/product/' + product.id + '/';
  const detail = await crawl(productPath);
  assert.ok(map.includes(productPath) && !map.includes('/product/blank-'));
  assert.ok(detail.includes('"@type":"Product"') && detail.includes('"priceCurrency":"IRR"'));
  assert.ok(detail.includes('property="og:url" content="' + env.LISHA_PUBLIC_URL + productPath + '"'));
  const items = [
    { productId: product.id, variantId: variant.id, colorId: variant.colorId, size: variant.size, qty: 1 },
  ];
  const quote = await customer.trpc.quote.mutate({ items });
  assert.equal(quote.totals.productsTotal, variant.price ?? product.price);
  assert.equal(quote.totals.finalTotal, quote.totals.productsTotal + quote.totals.shipping);
  await customer.trpc.favorites.save.mutate({ productId: product.id, saved: true });
  const checkout = {
    idempotencyKey: randomUUID(),
    confirmed: true,
    expectedProductsTotal: quote.totals.productsTotal,
    items,
    customer: {
      name: 'مشتری آزمایش خودکار',
      phone: env.LISHA_DEMO_CUSTOMER_PHONE,
      province: 'تهران',
      city: 'تهران',
      street: 'نشانی مصنوعی برای تست؛ ارسال واقعی ندارد',
      postalCode: '1111111111',
    },
  };
  await guest('/checkout', checkout, 401);
  const order = await customer.trpc.checkout.mutate(checkout);
  assert.equal(order.paymentStatus, 'not_paid');
  assert.equal(order.totals.finalTotal, quote.totals.finalTotal);
  assert.equal((await customer('/checkout', checkout, 201)).id, order.id);
  assert.ok((await admin.trpc.admin.orders.query()).some((o) => o.id === order.id));
  assert.equal((await customer(`/orders/${order.id}`)).id, order.id);
  await guest(`/orders/${order.id}`, undefined, 401);
  await customer(
    `/orders/${order.id}/pay`,
    { provider: 'zarinpal', expectedTotal: order.totals.finalTotal },
    503,
  );
  await stop();
  origin = await start();
  const returning = client(origin);
  await returning('/auth/demo', { phone: env.LISHA_DEMO_CUSTOMER_PHONE, code: env.LISHA_DEMO_CUSTOMER_CODE });
  assert.ok((await returning.trpc.catalog.query()).articles.some((a) => a.id === post.id));
  assert.equal((await returning(`/orders/${order.id}`)).id, order.id);
  assert.ok((await returning('/favorites')).productIds.includes(product.id));
  console.log(
    `Demo check passed: tRPC, REST, ${catalog.products.length} products, photos, page routes, both fixed logins, permissions, quote, checkout, idempotency and persistence after restart. No real payment or SMS was sent.`,
  );
} finally {
  await stop();
  const { db, pool } = connect(env.DATABASE_URL, 'public');
  try {
    await db.execute(sql`DROP SCHEMA IF EXISTS ${sql.identifier(namespace)} CASCADE`);
  } finally {
    await pool.end();
  }
  assert.equal(path.dirname(path.resolve(dataDir)), path.resolve(os.tmpdir()));
  assert.match(path.basename(dataDir), /^lisha-demo-check-/);
  await rm(dataDir, { recursive: true, force: true });
}

import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import { openStore } from './setup.mjs';
import { customers } from '../server/db/schema.js';
import { appRouter } from '../server/router.mjs';
import { printableGarments } from '../shared/print-spec.js';

test('new stores can create a custom blank and correct an unused variant without breaking orders', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'lisha-blank-'));
  const store = await openStore(dir, { fixtures: false });
  t.after(async () => {
    await store.close();
    await rm(dir, { recursive: true, force: true });
  });
  const { admin } = appRouter.createCaller({
    store,
    auth: { require() {}, requireAdmin() {} },
    user: { role: 'admin', id: 'editor' },
  });
  const category = await admin.saveCategory({
    id: 'clothing',
    name: 'پوشاک',
    tone: 'sage',
    published: true,
    featured: false,
    position: 0,
    image: '/assets/hoodies-front.png',
  });
  const data = {
    name: 'لباس سفارشی',
    image: category.image,
    type: 'custom',
    kind: 'hoodies',
    category: category.id,
    status: 'active',
    price: 1500000,
    sizeGuide: 'ابعاد محصول',
    care: 'نکات شست‌وشو',
    shippingNote: 'توضیحات ارسال',
    variants: [
      { sku: 'HOOD-1', size: '4X', colorId: 'ocean', colorName: 'دریایی', colorHex: '#345678', stock: 4 },
    ],
  };
  await assert.rejects(admin.saveProduct({ data: { ...data, image: '' } }), { code: 'BAD_REQUEST' });
  const blank = await admin.saveProduct({ data });
  assert.equal(blank.id, 'blank-hoodies');
  assert.equal(blank.sizeGuide, data.sizeGuide);
  assert.equal(blank.care, data.care);
  assert.equal(blank.shippingNote, data.shippingNote);
  const save = (p, changes) =>
    admin.saveProduct({ id: p.id, data: { ...p, variants: [{ ...p.variants[0], ...changes }] } });
  const renamed = await save(blank, { size: 'اندازه اختصاصی', colorId: 'blue' });
  const variant = renamed.variants[0];
  assert.equal(variant.id, blank.variants[0].id);
  assert.equal(variant.size, 'اندازه اختصاصی');
  assert.equal(variant.colorId, 'blue');
  assert.equal(printableGarments(await store.products())[0].available, 4);
  await assert.rejects(save(renamed, { id: 'unknown' }), { code: 'CONFLICT' });
  await assert.rejects(save(renamed, { size: 'a'.repeat(31) }), { code: 'BAD_REQUEST' });
  await store.db.insert(customers).values({ id: 'buyer', phone: '09999999999', created_at: Date.now() });
  await store.insertOrder(
    { id: 'test', customerId: 'buyer', status: 'awaiting_payment', items: [{ variantId: variant.id }] },
    'test',
    'test',
  );
  await assert.rejects(save(renamed, { size: '4X' }), { code: 'CONFLICT' });
  const stocked = await save(renamed, { stock: 3 });
  assert.equal(stocked.variants[0].stock, 3);
  await admin.saveProduct({ id: stocked.id, data: { ...stocked, status: 'archived' } });
  await assert.rejects(admin.saveProduct({ data }), { code: 'CONFLICT' });
  assert.equal(printableGarments(await store.products()).length, 0);
});

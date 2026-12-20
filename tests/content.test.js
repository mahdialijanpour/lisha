import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { mkdtemp, rm } from 'node:fs/promises';
import { openStore } from './setup.mjs';
import { appRouter } from '../server/router.mjs';
import { publishedEntry } from '../server/content.mjs';

const category = {
  id: 'caps',
  name: 'کلاه',
  image: '/assets/tote.webp',
  tone: 'sage',
  published: true,
  featured: true,
  position: 1,
};
const post = {
  id: 'story',
  title: 'قصهٔ تازه',
  tag: 'دوست‌داشتنی',
  text: 'یک نوشته با دو سطر\nسطر دوم',
  published: false,
  position: 0,
  featured: true,
  image: '/assets/hero.webp',
};
async function fixture(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'lisha-content-'));
  const store = await openStore(dir);
  t.after(async () => {
    await store.close();
    await rm(dir, { recursive: true, force: true });
  });
  const caller = appRouter.createCaller({
    store,
    auth: { require() {}, requireAdmin() {} },
    user: { role: 'admin', id: 'editor' },
    commerce: { settings: async () => ({}) },
  });
  return { store, admin: caller.admin, catalog: caller.catalog };
}

test('published journal entries keep their order and drafts stay out of public lists and detail pages', async (t) => {
  const { store, admin, catalog } = await fixture(t);
  const draft = await admin.saveArticle(post);
  assert.equal((await admin.content()).articles.length, 4);
  assert.equal((await catalog()).articles.length, 3);
  assert.equal(await publishedEntry(store, 'article', draft.id), undefined);
  const published = await admin.saveArticle({ ...draft, published: true });
  const [card] = (await catalog()).articles;
  assert.equal(card.id, draft.id);
  assert.equal(card.text, undefined);
  assert.equal((await publishedEntry(store, 'article', published.id)).text, post.text);
  await assert.rejects(admin.saveArticle({ ...draft, title: 'stale' }), (e) => e.code === 'CONFLICT');
  await assert.rejects(admin.saveArticle({ ...post, image: 'https://example.com/image.jpg', id: 'remote' }));
  await admin.deleteContent({ kind: 'article', id: published.id, version: published.version });
  assert.equal((await admin.content()).articles.length, 3);
  assert.equal(await publishedEntry(store, 'article', published.id), undefined);
});

test('articles and categories preserve omitted SEO overrides and allow explicit clearing', async (t) => {
  const { store, admin } = await fixture(t);
  for (const [kind, save, sample] of [
    ['article', admin.saveArticle, post],
    ['category', admin.saveCategory, category],
  ]) {
    const data = { ...sample, published: true };
    const original = await save(data);
    assert.equal(original.seoTitle, '');
    assert.equal(original.seoDescription, '');
    const edit = { ...data, version: original.version };
    await assert.rejects(save({ ...edit, seoTitle: 'س'.repeat(101) }), (e) => e.code === 'BAD_REQUEST');
    await assert.rejects(save({ ...edit, seoDescription: 'ف'.repeat(201) }), (e) => e.code === 'BAD_REQUEST');
    const updated = await save({
      ...edit,
      seoTitle: '  خرید هودی چاپی  ',
      seoDescription: '  راهنمای انتخاب هودی با طرح دلخواه  ',
    });
    const toggled = await save({ ...data, featured: false, version: updated.version });
    const page = await publishedEntry(store, kind, sample.id);
    assert.equal(page.seoTitle, 'خرید هودی چاپی');
    assert.equal(page.seoDescription, 'راهنمای انتخاب هودی با طرح دلخواه');
    const cleared = await save({ ...toggled, seoTitle: '', seoDescription: ' ' });
    assert.equal(cleared.seoTitle, '');
    assert.equal(cleared.seoDescription, '');
  }
});

test('categories accept new products, hide linked items without changing inventory and guard deletion', async (t) => {
  const { store, admin, catalog } = await fixture(t);
  const row = await admin.saveCategory(category);
  assert.equal((await catalog()).categories[0].id, row.id);
  await assert.rejects(admin.saveCategory(category), (e) => e.code === 'CONFLICT');
  await assert.rejects(admin.saveCategory({ ...category, id: 'all' }));
  await assert.rejects(admin.saveCategory({ ...category, id: 'other' }), (e) => e.code === 'CONFLICT');
  const data = {
    name: 'کلاه آفتابی',
    image: row.image,
    type: 'ready',
    category: row.id,
    status: 'active',
    price: 320000,
    seoTitle: 'کلاه تابستانی',
    seoDescription: 'کلاه آفتابی با طرح گل',
    featured: true,
    homePosition: 3,
    variants: [
      { sku: 'CAP1', size: 'تک‌سایز', colorId: 'cream', colorName: 'شیری', colorHex: '#eadca0', stock: 4 },
    ],
  };
  const item = await admin.saveProduct({ data });
  const saved = await store.product(item.id);
  assert.equal(saved.homePosition, 3);
  assert.equal(saved.seoTitle, data.seoTitle);
  assert.equal(saved.seoDescription, data.seoDescription);
  await assert.rejects(
    admin.deleteContent({ kind: 'category', id: row.id, version: row.version }),
    (e) => e.code === 'CONFLICT',
  );
  const hidden = await admin.saveCategory({ ...row, published: false });
  assert.ok(!(await catalog()).categories.some((c) => c.id === row.id));
  await assert.rejects(
    admin.saveProduct({ data: { ...data, name: 'کالای دوم', variants: [{ ...data.variants[0], sku: 'CAP2' }] } }),
    (e) => e.code === 'CONFLICT' && e.message.includes('دسته'),
  );
  assert.equal(await store.product(item.id), null);
  assert.equal((await admin.product(item.id)).available, 4);
  assert.equal(await publishedEntry(store, 'category', row.id), undefined);
  const visible = await admin.saveCategory({ ...hidden, published: true, featured: false, name: 'کلاه‌ها' });
  assert.equal((await store.product(item.id)).available, 4);
  assert.equal((await publishedEntry(store, 'category', row.id)).name, 'کلاه‌ها');
  await admin.saveProduct({ id: item.id, data: { ...item, category: 'hoodies', featured: false } });
  await admin.deleteContent({ kind: 'category', id: visible.id, version: visible.version });
  await assert.rejects(admin.saveProduct({ data }), (e) => e.code === 'CONFLICT');
  assert.equal((await store.product(item.id)).featured, false);
});

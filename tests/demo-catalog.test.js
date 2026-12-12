import { sql } from 'drizzle-orm';
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { mkdtemp, mkdir, readFile, writeFile, readdir, rm, rename } from 'node:fs/promises';
import { openStore } from './setup.mjs';
import { exportDemo as exportDemoCatalog, prepareDemo as prepareDemoCatalog } from './setup.mjs';

const env = {
  LISHA_DEMO_AUTH: 'true',
  LISHA_DEMO_ADMIN_PHONE: '09999990001',
  LISHA_DEMO_ADMIN_CODE: '735291',
  LISHA_DEMO_CUSTOMER_PHONE: '09999990002',
  LISHA_DEMO_CUSTOMER_CODE: '426815',
};

test('a fresh database stays empty across restarts without demo products or pricing', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'lisha-empty-'));
  try {
    for (let i = 0; i < 2; i++) {
      const store = await openStore(dir, { fixtures: false });
      try {
        for (const table of ['products', 'variants', 'articles', 'categories', 'inventory_ledger']) {
          assert.equal(
            (await store.db.execute(sql`SELECT COUNT(*)::int AS n FROM ${sql.identifier(table)}`)).rows[0].n,
            0,
          );
        }
        assert.equal(await store.setting('printPricing'), null);
        assert.equal(await store.setting('catalogSeeded'), null);
        assert.equal(await store.setting('demoCatalogSeeded'), null);
      } finally {
        await store.close();
      }
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('legacy bundles derive categories from stock and skip retired sample prices', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'lisha-v1-'));
  const dataDir = path.join(root, 'target');
  try {
    const catalog = {
      version: 1,
      products: [
        {
          id: 'single',
          name: 'Single item',
          category: 'my-collection',
          type: 'ready',
          status: 'active',
          price: 30000,
        },
      ],
      variants: [
        {
          id: 'one',
          product_id: 'single',
          sku: 'one',
          size: 'S',
          color_id: 'blue',
          color_name: 'blue',
          color_hex: '#010203',
          stock: 1,
          active: 1,
        },
      ],
      settings: { printPricing: { sample: true } },
      media: [],
    };
    await writeFile(path.join(root, 'catalog.json'), JSON.stringify(catalog));
    await prepareDemoCatalog({ dataDir, env, catalogDir: root });
    const target = await openStore(dataDir);
    try {
      assert.equal((await target.product('single')).available, 1);
      assert.deepEqual((await target.db.execute(sql`SELECT id FROM categories`)).rows, [
        { id: 'my-collection' },
      ]);
      assert.equal(await target.setting('printPricing'), null);
      assert.deepEqual((await target.db.execute(sql`SELECT id FROM articles`)).rows, []);
    } finally {
      await target.close();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('portable catalog excludes private data, restores images and preserves later demo changes', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'lisha-catalog-'));
  const sourceDir = path.join(root, 'source'),
    catalogDir = path.join(root, 'bundle'),
    dataDir = path.join(root, 'data');
  try {
    const source = await openStore(sourceDir);
    const mediaId = 'a'.repeat(32),
      orphanId = 'b'.repeat(32),
      image = Buffer.from('public catalog image');
    try {
      await mkdir(path.join(sourceDir, 'catalog'), { recursive: true });
      await writeFile(path.join(sourceDir, 'catalog', mediaId + '.png'), image);
      await writeFile(path.join(sourceDir, 'catalog', orphanId + '.png'), 'unused image');
      await source.db.execute(
        sql`INSERT INTO media VALUES(${mediaId},${mediaId + '.png'},${'image/png'},${1})`,
      );
      await source.db.execute(
        sql`INSERT INTO media VALUES(${orphanId},${orphanId + '.png'},${'image/png'},${1})`,
      );
      const p = await source.product('coffee-cat', { admin: true });
      await source.db.execute(
        sql`UPDATE products SET payload=${JSON.stringify({ ...p, name: 'Portable product', image: `/api/catalog/media/${mediaId}`, privateNote: 'PRIVATE-NEVER-EXPORT' })} WHERE id=${p.id}`,
      );
      await source.db.execute(
        sql`INSERT INTO customers VALUES(${'private-customer'},${'09123456789'},${'PRIVATE-NEVER-EXPORT'},${1})`,
      );
      await source.db.execute(
        sql`INSERT INTO orders VALUES(${'private-order'},${'private-customer'},${'private-request'},${'private-hash'},${'{"private":"PRIVATE-NEVER-EXPORT"}'},${'draft'},${1})`,
      );
      await source.db.execute(
        sql`UPDATE articles SET published=false, text='PRIVATE-NEVER-EXPORT' WHERE id='care'`,
      );
      await source.db.execute(sql`UPDATE categories SET name='Portable category' WHERE id='hoodies'`);
      await source.setSetting('privateProviderKey', 'PRIVATE-NEVER-EXPORT');
      await source.setSetting('shippingMode', 'recipient');
      await source.setSetting('shippingFee', 0);
      await source.setSetting('storefront', {
        slides: [{ image: `/api/catalog/media/${mediaId}` }],
        name: 'My store',
      });
      await source.db.execute(
        sql`UPDATE products SET payload = payload || '{"seoTitle":"Dynamic SEO","care":"Dynamic text"}'::jsonb WHERE id = 'coffee-cat'`,
      );
      await source.db.execute(
        sql`UPDATE products SET payload = payload || '{"status":"archived"}'::jsonb WHERE id = 'blank-hoodies'`,
      );
      await source.db.execute(sql`UPDATE variants SET stock=17 WHERE product_id=${p.id}`);
    } finally {
      await source.close();
    }
    const bundle = await exportDemoCatalog(sourceDir, catalogDir);
    assert.equal(bundle.media.length, 1);
    assert.ok(!bundle.products.some((p) => p.id === 'blank-hoodies'));
    assert.ok(!bundle.variants.some((v) => v.product_id === 'blank-hoodies'));
    assert.deepEqual(await readdir(path.join(catalogDir, 'media')), [mediaId + '.png']);
    const text = await readFile(path.join(catalogDir, 'catalog.json'), 'utf8');
    assert.equal(text.includes('PRIVATE-NEVER-EXPORT'), false);
    assert.equal(text.includes('09123456789'), false);
    assert.equal(text.includes('otpSecret'), false);
    assert.deepEqual(Object.keys(bundle).sort(), [
      'articles',
      'categories',
      'media',
      'products',
      'settings',
      'variants',
      'version',
    ]);
    await assert.rejects(prepareDemoCatalog({ dataDir, env: {}, catalogDir }), /Enable LISHA_DEMO_AUTH/);
    const result = await prepareDemoCatalog({ dataDir, env, catalogDir, onlyIfNew: true });
    assert.equal(result.products, bundle.products.length);
    assert.deepEqual(await readFile(path.join(dataDir, 'catalog', mediaId + '.png')), image);
    const target = await openStore(dataDir);
    assert.equal(
      (await target.db.execute(sql`SELECT name FROM categories WHERE id='hoodies'`)).rows[0].name,
      'Portable category',
    );
    assert.equal((await target.db.execute(sql`SELECT id FROM articles WHERE id='care'`)).rows.length, 0);
    try {
      assert.equal((await target.product('coffee-cat')).name, 'Portable product');
      assert.equal((await target.product('coffee-cat')).seoTitle, 'Dynamic SEO');
      assert.equal((await target.product('coffee-cat')).care, 'Dynamic text');
      assert.equal((await target.setting('storefront')).name, 'My store');
      assert.equal((await target.product('daisy-tote', { admin: true })).variants[0].stock, 0);
      assert.equal((await target.product('coffee-cat', { admin: true })).variants[0].stock, 17);
      assert.equal((await target.db.execute(sql`SELECT COUNT(*)::int AS n FROM customers`)).rows[0].n, 0);
      assert.equal((await target.db.execute(sql`SELECT COUNT(*)::int AS n FROM orders`)).rows[0].n, 0);
      assert.equal(await target.setting('privateProviderKey'), null);
      await target.db.execute(sql`UPDATE variants SET stock=2 WHERE product_id=${'coffee-cat'}`);
      await target.db.execute(
        sql`INSERT INTO customers VALUES(${'demo-buyer'},${'09999990002'},${'Demo buyer'},${1})`,
      );
      await target.db.execute(
        sql`INSERT INTO orders VALUES(${'demo-order'},${'demo-buyer'},${'demo-request'},${'demo-hash'},${'{}'},${'draft'},${1})`,
      );
    } finally {
      await target.close();
    }
    assert.equal((await prepareDemoCatalog({ dataDir, env, catalogDir })).skipped, true);
    assert.equal((await prepareDemoCatalog({ dataDir, env, catalogDir, onlyIfNew: true })).skipped, true);
    const reopened = await openStore(dataDir);
    try {
      assert.equal((await reopened.product('coffee-cat', { admin: true })).variants[0].stock, 2);
      assert.equal((await reopened.db.execute(sql`SELECT COUNT(*)::int AS n FROM orders`)).rows[0].n, 1);
    } finally {
      await reopened.close();
    }
    // A live directory without the demo marker must never be replaced.
    await assert.rejects(prepareDemoCatalog({ dataDir: sourceDir, env, catalogDir }), /new data directory/);
    const unchanged = await openStore(sourceDir);
    try {
      assert.equal((await unchanged.db.execute(sql`SELECT COUNT(*)::int AS n FROM orders`)).rows[0].n, 1);
    } finally {
      await unchanged.close();
    }
    const occupied = path.join(root, 'edited-settings');
    const edited = await openStore(occupied, { fixtures: false });
    try {
      await edited.setSetting('storefront', { name: 'Existing store' });
    } finally {
      await edited.close();
    }
    await assert.rejects(prepareDemoCatalog({ dataDir: occupied, env, catalogDir }), /unused database/);

    // Imported images must never overwrite edits, even when the target database is new.
    const oldFiles = path.join(root, 'existing-files');
    const oldFile = path.join(oldFiles, 'catalog', mediaId + '.png');
    await mkdir(path.dirname(oldFile), { recursive: true });
    await writeFile(oldFile, 'existing image');
    await assert.rejects(prepareDemoCatalog({ dataDir: oldFiles, env, catalogDir }), /already exists/);
    assert.equal(await readFile(oldFile, 'utf8'), 'existing image');
    await writeFile(oldFile, image);
    assert.equal(
      (await prepareDemoCatalog({ dataDir: oldFiles, env, catalogDir })).products,
      bundle.products.length,
    );

    // A missing bundled image must not leave a partially imported catalog.
    const retryDir = path.join(root, 'retry');
    const imagePath = path.join(catalogDir, 'media', mediaId + '.png');
    await rename(imagePath, imagePath + '.held');
    await assert.rejects(
      prepareDemoCatalog({ dataDir: retryDir, env, catalogDir, onlyIfNew: true }),
      /ENOENT/,
    );
    await rename(imagePath + '.held', imagePath);
    assert.equal(
      (await prepareDemoCatalog({ dataDir: retryDir, env, catalogDir, onlyIfNew: true })).products,
      bundle.products.length,
    );
    assert.equal(
      (await prepareDemoCatalog({ dataDir: retryDir, env, catalogDir, onlyIfNew: true })).skipped,
      true,
    );
  } finally {
    assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
    assert.match(path.basename(root), /^lisha-catalog-/);
    await rm(root, { recursive: true, force: true });
  }
});

import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { CommerceStore } from './commerce-store.mjs';
import { demoAccounts } from './demo-auth.mjs';
import * as t from './db/schema.js';
import { eq, inArray } from 'drizzle-orm';
import { connect } from './db/connection.mjs';
import { validPricing } from '../shared/pricing.js';
import { legacyCategories } from './legacy-categories.mjs';

const bundleDir = path.resolve('demo-catalog');
const settingKeys = ['printPricing', 'shippingMode', 'shippingFee', 'shippingPolicyV2', 'storefront'];
const productKeys = [
  'id',
  'type',
  'kind',
  'name',
  'subtitle',
  'description',
  'category',
  'price',
  'image',
  'badge',
  'color',
  'status',
  'featured',
  'homePosition',
  'includedPrint',
  'seoTitle',
  'seoDescription',
  'sizeGuide',
  'care',
  'shippingNote',
];
const variantKeys = [
  'id',
  'product_id',
  'sku',
  'size',
  'color_id',
  'color_name',
  'color_hex',
  'stock',
  'price',
  'active',
  'version',
];
const pick = (value, keys) =>
  Object.fromEntries(keys.filter((k) => Object.hasOwn(value, k)).map((k) => [k, value[k]]));
const validMedia = (m) =>
  /^[a-f0-9]{32}$/.test(m.id) &&
  new RegExp(`^${m.id}\\.(jpg|png|webp)$`).test(m.file) &&
  ['image/jpeg', 'image/png', 'image/webp'].includes(m.mime);

async function restoreMedia(source, destination) {
  try {
    await copyFile(source, destination, constants.COPYFILE_EXCL);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    // A previous attempt can leave a completed file behind after the SQL transaction rolls back.
    const [existing, incoming] = await Promise.all([readFile(destination), readFile(source)]);
    if (!existing.equals(incoming))
      throw Error('A different catalog image already exists. Import cancelled.');
  }
}

// Export only the catalog; customer, session and order tables never enter the bundle.

export async function exportDemoCatalog(sourceDir, targetDir = bundleDir, connection = connect()) {
  const store = new CommerceStore(sourceDir, connection);
  try {
    const catalog = await store.transaction(async () => {
      const categories = await store.db.select().from(t.categories).where(eq(t.categories.published, true));
      const categoryIds = new Set(categories.map((row) => row.id));
      const products = (await store.db.select().from(t.products).orderBy(t.products.position))
        .filter(
          (row) =>
            row.payload.status === 'active' &&
            (row.payload.type === 'custom' || categoryIds.has(row.payload.category)),
        )
        .map((row) => pick(row.payload, productKeys));
      const productIds = new Set(products.map((row) => row.id));
      // Draft journal entries and their private notes must not enter the tracked bundle.
      const articles = await store.db.select().from(t.articles).where(eq(t.articles.published, true));
      const settings = {};
      for (const key of settingKeys) {
        const value = await store.setting(key);
        if (value !== null && (key !== 'printPricing' || validPricing(value))) settings[key] = value;
      }
      const storefront = settings.storefront || {};
      const mediaIds = new Set(
        [
          ...[...products, ...categories, ...articles, ...(storefront.slides || [])].map((p) => p.image),
          storefront.aboutImage,
          storefront.logo,
        ]
          .map((image) => /^\/api\/catalog\/media\/([a-f0-9]{32})$/.exec(image)?.[1])
          .filter(Boolean),
      );
      const media = mediaIds.size
        ? await store.db.select({ id: t.media.id, file: t.media.file, mime: t.media.mime }).from(t.media)
          .where(inArray(t.media.id, [...mediaIds]))
        : [];
      if (media.length !== mediaIds.size || media.some((m) => !validMedia(m)))
        throw Error('A catalog image is missing or invalid.');
      const variants = (await store.db.select().from(t.variants).orderBy(t.variants.position))
        .filter((v) => productIds.has(v.product_id))
        .map((v) => pick(v, variantKeys));
      return { version: 2, products, categories, articles, variants, media, settings };
    });
    await mkdir(path.join(targetDir, 'media'), { recursive: true });
    const images = catalog.media.length
      ? await store.db.select({ id: t.media.id, bytes: t.media.bytes }).from(t.media)
        .where(inArray(t.media.id, catalog.media.map(m => m.id)))
      : [];
    for (const m of catalog.media) {
      const source = images.find(image => image.id === m.id)?.bytes;
      const destination = path.join(targetDir, 'media', m.file);
      if (source) await writeFile(destination, source);
      else await copyFile(path.join(sourceDir, 'catalog', m.file), destination);
    }
    await writeFile(path.join(targetDir, 'catalog.json'), JSON.stringify(catalog, null, 2) + '\n');
    return catalog;
  } finally {
    await store.close();
  }
}

export async function prepareDemoCatalog({
  dataDir,
  env = process.env,
  catalogDir = bundleDir,
  onlyIfNew = false,
  connection,
}) {
  if (!demoAccounts(env)) throw Error('Enable LISHA_DEMO_AUTH and configure both demo accounts first.');
  const store = new CommerceStore(dataDir, connection);
  try {
    return await store.transaction(async () => {
      if (await store.setting('demoCatalogSeeded')) return { skipped: true };
      for (const table of [
        t.products,
        t.categories,
        t.articles,
        t.customers,
        t.orders,
        t.sessions,
        t.media,
        t.administrators,
        t.audit,
        t.expenses,
      ]) {
        if ((await store.db.select().from(table).limit(1)).length) {
          if (onlyIfNew) return { skipped: true };
          throw Error('Demo import requires a new data directory and an empty database.');
        }
      }
      for (const key of settingKeys) {
        if ((await store.setting(key)) !== null) throw Error('Demo import requires an unused database.');
      }
      const catalog = JSON.parse(await readFile(path.join(catalogDir, 'catalog.json'), 'utf8'));
      if (
        ![1, 2].includes(catalog.version) ||
        (catalog.version === 2 &&
          (!Array.isArray(catalog.categories) ||
            !Array.isArray(catalog.articles) ||
            catalog.products?.some(
              (p) => p.type !== 'custom' && !catalog.categories.some((c) => c.id === p.category),
            ))) ||
        !Array.isArray(catalog.products) ||
        !Array.isArray(catalog.variants) ||
        !Array.isArray(catalog.media) ||
        catalog.media.some((m) => !validMedia(m))
      )
        throw Error('Invalid demo catalog bundle.');
      await mkdir(path.join(dataDir, 'catalog'), { recursive: true });
      for (const m of catalog.media)
        await restoreMedia(path.join(catalogDir, 'media', m.file), path.join(dataDir, 'catalog', m.file));
      const categories = catalog.version === 2 ? catalog.categories : legacyCategories(catalog.products);
      if (categories.length) await store.db.insert(t.categories).values(categories);
      if (catalog.version === 2 && catalog.articles.length)
        await store.db.insert(t.articles).values(catalog.articles);
      if (catalog.products.length)
        await store.db.insert(t.products).values(
          catalog.products.map((p) => ({
            id: p.id,
            payload: pick(p, productKeys),
            updated_at: Date.now(),
          })),
        );
      const variants = catalog.variants.map((v) => pick(v, variantKeys));
      if (variants.length) await store.db.insert(t.variants).values(variants);
      for (const v of variants)
        if (v.stock) await store.ledger(v.id, v.stock, 'demo_initial_stock', 'demo-setup');
      if (catalog.media.length)
        await store.db.insert(t.media).values(await Promise.all(catalog.media.map(async m => ({
          ...m,
          bytes: await readFile(path.join(catalogDir, 'media', m.file)),
          created_at: Date.now(),
        }))));
      for (const key of settingKeys) {
        const value = catalog.settings?.[key];
        if (value != null && (key !== 'printPricing' || validPricing(value)))
          await store.setSetting(key, value);
      }
      await store.setSetting('demoCatalogSeeded', true);
      await store.audit('demo-setup', 'demo.catalog.prepare', 'catalog', {
        products: catalog.products.length,
      });
      return { products: catalog.products.length, media: catalog.media.length };
    });
  } finally {
    await store.close();
  }
}

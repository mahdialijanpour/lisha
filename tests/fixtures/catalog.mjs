import { randomUUID } from 'node:crypto';
import * as t from '../../server/db/schema.js';
import { colors, defaultPricing, models, sizes } from './print.js';

// Explicit test fixture only, never called during application or migration startup.
export async function insertCatalogFixture(connection, { stock = 0 } = {}) {
  if (!/^(test|smoke)_[a-f0-9]{32}$/.test(connection.namespace))
    throw Error('A temporary test schema is required.');
  const categories = ['hoodies', 'tote-bags', 'sweatshirts', 'mugs'].map((id, i) => ({
    id,
    name: id,
    published: true,
    image: '',
    position: (i + 1) * 10,
    createdAt: Date.now(),
  }));
  const articles = ['care', 'tote-days', 'your-print'].map((id, i) => ({
    id,
    title: 'نوشتهٔ آزمایشی ' + (i + 1),
    image: '/assets/hero.webp',
    published: true,
    text: 'مقدمه\n\n## یک\n\nبخش یک\n\n## دو\n\nبخش دو\n\n## سه\n\nبخش سه\n\n## چهار\n\nبخش چهار',
    position: (i + 1) * 10,
    createdAt: Date.now(),
  }));
  const ready = [
    {
      id: 'coffee-cat',
      category: 'hoodies',
      name: 'هودی گربه',
      image: '/assets/coffee-cat.webp',
      price: 5200000,
      includedPrint: { widthCm: 20, heightCm: 30, fit: 'contain', includedInPrice: true },
    },
    { id: 'daisy-tote', category: 'tote-bags', name: 'توت‌بگ گل', image: '/assets/tote.webp', price: 390000 },
  ].map((p) => ({ ...p, type: 'ready' }));
  const blanks = Object.entries(models).map(([kind, m]) => ({
    id: 'blank-' + kind,
    name: m.name,
    kind,
    category: kind,
    image: '/assets/' + m.image,
    price: m.price,
    type: 'custom',
  }));
  await connection.db.transaction(async (db) => {
    await db.insert(t.categories).values(categories);
    await db.insert(t.articles).values(articles);
    await db.insert(t.settings).values({ key: 'printPricing', value: JSON.stringify(defaultPricing) });
    for (const p of [...ready, ...blanks]) {
      await db
        .insert(t.products)
        .values({
          id: p.id,
          updated_at: Date.now(),
          payload: { ...p, featured: p.type === 'ready', status: 'active' },
        });
      const tote = p.category === 'tote-bags';
      const variants =
        p.type === 'custom' ? colors : colors.filter((c) => c.id === (tote ? 'cream' : 'black'));
      await db.insert(t.variants).values(
        (tote ? ['تک‌سایز'] : sizes.map((s) => s[0])).flatMap((size) =>
          variants.map((c) => ({
            id: randomUUID(),
            product_id: p.id,
            sku: [p.id, c.id, size].join('-'),
            size,
            color_id: c.id,
            color_name: c.name,
            color_hex: c.hex,
            stock,
          })),
        ),
      );
    }
  });
}

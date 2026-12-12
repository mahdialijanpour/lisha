import { readStorefront } from './storefront.mjs';
import { randomBytes } from 'node:crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { categories, articles, products, media } from './db/schema.js';
import { productImage, problem } from './commerce-store.mjs';

const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(80);
const version = z.number().int().positive();
const fields = z.object({
  id: slug.optional(),
  version: version.optional(),
  image: z.string().trim().max(200),
  seoTitle: z.string().trim().max(100).optional(),
  seoDescription: z.string().trim().max(200).optional(),
  published: z.boolean(),
  featured: z.boolean(),
  position: z.number().int().min(0).max(9999),
});
export const articleInput = fields.extend({
  title: z.string().trim().min(1).max(150),
  tag: z.string().trim().max(80).default(''),
  text: z.string().trim().min(1).max(50000),
});
export const categoryInput = fields.extend({
  name: z.string().trim().min(1).max(60),
  cardTitle: z.string().trim().max(80).default(''),
  subtitle: z.string().trim().max(120).default(''),
  guide: z.string().trim().max(6000).optional(),
  articleId: z.union([slug, z.literal('')]).optional(),
  tone: z.enum(['lilac', 'peach', 'sage', 'rose']),
});
export const deleteInput = z.object({ kind: z.enum(['category', 'article']), id: slug, version });

const tables = { category: categories, article: articles };
const order = (t) => [t.position, desc(t.createdAt), t.id];

export async function publishedContent(store) {
  const [categoryList, posts, storefront] = await Promise.all([
    store.db
      .select()
      .from(categories)
      .where(eq(categories.published, true))
      .orderBy(...order(categories)),
    store.db
      .select({
        id: articles.id,
        title: articles.title,
        tag: articles.tag,
        image: articles.image,
        featured: articles.featured,
      })
      .from(articles)
      .where(eq(articles.published, true))
      .orderBy(...order(articles)),
    readStorefront(store),
  ]);
  return { categories: categoryList, articles: posts, storefront };
}

export async function publishedEntry(store, kind, id) {
  const table = tables[kind];
  const [entry] = await store.db
    .select()
    .from(table)
    .where(and(eq(table.id, id), eq(table.published, true)));
  return entry;
}

export async function adminContent(store) {
  const [categoryList, posts, storefront] = await Promise.all([
    store.db
      .select()
      .from(categories)
      .orderBy(...order(categories)),
    store.db
      .select()
      .from(articles)
      .orderBy(...order(articles)),
    readStorefront(store),
  ]);
  return { categories: categoryList, articles: posts, storefront };
}

async function currentEntry(store, table, id, version) {
  const [row] = await store.db.select().from(table).where(eq(table.id, id));
  if (version === undefined && row) problem('این نشانی قبلاً استفاده شده. نشانی دیگری انتخاب کن.', 409);
  if (version !== undefined && (!row || row.version !== version))
    problem('اطلاعات تغییر کرده. فهرست را تازه کن و دوباره وارد ویرایش شو.', 409);
  return row;
}

export async function saveContent(store, actor, kind, input) {
  const table = tables[kind];
  const { id: requested, version, ...values } = input;
  if (version !== undefined && !requested) problem('شناسهٔ ویرایش مشخص نیست.');
  const id = requested || kind + '-' + randomBytes(8).toString('hex');
  if (kind === 'category' && id === 'all') problem('نشانی all برای همهٔ محصولات رزرو شده است.');
  return store.transaction(async () => {
    const existing = await currentEntry(store, table, id, version);
    if (kind === 'category') {
      if (values.articleId && values.articleId !== existing?.articleId) {
        const [linkedPost] = await store.db.select({id:articles.id}).from(articles).where(eq(articles.id, values.articleId));
        if (!linkedPost) problem('نوشتهٔ انتخاب‌شده دیگر وجود ندارد.', 409);
      }
      const [other] = await store.db
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.name, values.name));
      if (other && other.id !== id) problem('یک دسته با همین نام وجود دارد.', 409);
    }
    if (values.image || kind === 'article') {
      values.image = productImage(values.image);
      if (values.image.startsWith('/api/')) {
        const [image] = await store.db
          .select({ id: media.id })
          .from(media)
          .where(eq(media.id, values.image.split('/').at(-1)));
        if (!image) problem('تصویر پیدا نشد. دوباره بارگذاری کن.');
      }
    }
    const [result] = existing
      ? await store.db
          .update(table)
          .set({ ...values, version: existing.version + 1 })
          .where(eq(table.id, id))
          .returning()
      : await store.db
          .insert(table)
          .values({ ...values, id, createdAt: Date.now() })
          .returning();
    await store.audit(actor, kind + (existing ? '.update' : '.create'), id, {
      published: values.published,
      featured: values.featured,
    });
    return result;
  });
}

export async function deleteContent(store, actor, { kind, id, version }) {
  const table = tables[kind];
  return store.transaction(async () => {
    await currentEntry(store, table, id, version);
    if (kind === 'category') {
      const [linked] = await store.db
        .select({ id: products.id })
        .from(products)
        .where(sql`${products.payload}->>'category'=${id}`)
        .limit(1);
      if (linked) problem('این دسته محصول دارد. اول دستهٔ محصولات را تغییر بده یا این دسته را پنهان کن.', 409);
    }
    if (kind === 'article') {
      await store.db.update(categories).set({articleId:'', version: sql`${categories.version}+1`}).where(eq(categories.articleId, id));
    }
    await store.db.delete(table).where(eq(table.id, id));
    await store.audit(actor, kind + '.delete', id);
    return { ok: true };
  });
}

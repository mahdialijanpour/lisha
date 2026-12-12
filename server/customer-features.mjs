import { randomUUID } from 'node:crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import {
  customer_favorites as favorites,
  customers,
  products,
  product_reviews as reviews,
} from './db/schema.js';
import { problem, publicProduct } from './commerce-store.mjs';

export async function favoriteIds(store, user) {
  const rows = await store.db
    .select()
    .from(favorites)
    .where(eq(favorites.customer_id, user.id))
    .orderBy(desc(favorites.created_at));
  return { productIds: rows.map((r) => r.product_id) };
}
export async function saveFavorite(store, user, { productId, saved }) {
  return store.transaction(async () => {
    if (saved) {
      const product = await store.product(productId);
      if (product?.type !== 'ready') problem('این محصول برای ذخیره در دسترس نیست.', 404);
      await store.db
        .insert(favorites)
        .values({ customer_id: user.id, product_id: productId, created_at: Date.now() })
        .onConflictDoNothing();
    } else
      await store.db
        .delete(favorites)
        .where(and(eq(favorites.customer_id, user.id), eq(favorites.product_id, productId)));
    return favoriteIds(store, user);
  }, 'favorites:' + user.id);
}
async function present(store, user, { own = false, productId, verifiedOnly = false } = {}) {
  const verified = sql`exists (
  select 1 from orders o where o.customer_id=${reviews.customer_id}
  and o.status in ('paid','processing','shipped','completed')
  and o.payload->>'paymentStatus'='paid' and coalesce(o.payload->>'refundRequired','false')!='true'
  and o.payload->'items' @> jsonb_build_array(jsonb_build_object('productId',${reviews.product_id}))
 )`;
  const rows = await store.db
    .select({ review: reviews, name: customers.name, product: products.payload, verified })
    .from(reviews)
    .innerJoin(customers, eq(customers.id, reviews.customer_id))
    .innerJoin(products, eq(products.id, reviews.product_id))
    .where(
      and(
        own ? eq(reviews.customer_id, user.id) : publicProduct,
        productId ? eq(reviews.product_id, productId) : undefined,
        verifiedOnly ? verified : undefined,
      ),
    )
    .orderBy(desc(own ? reviews.updated_at : reviews.created_at));
  return rows.map(({ review: r, name, product: p, verified }) => ({
    id: r.id,
    rating: r.rating,
    text: r.body,
    author: name.trim().split(/\s+/)[0] || 'دوست لیشا',
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
    verifiedPurchase: verified,
    isOwn: user?.id === r.customer_id,
    product: { id: p.id, name: p.name, image: p.image },
  }));
}
export async function ownReviews(store, user) {
  return { reviews: await present(store, user, { own: true }) };
}
export async function buyerReviews(store, user) {
  const rows = await present(store, user, { verifiedOnly: true });
  return { reviews: rows.slice(0, 12), total: rows.length };
}
export async function productReviews(store, user, productId, input) {
  const product = await store.product(productId);
  if (product?.type !== 'ready') problem('محصول پیدا نشد.', 404);
  if (input) {
    const { rating, text } = input,
      updated_at = Date.now();
    await store.transaction(async () => {
      await store.db
        .insert(reviews)
        .values({
          id: randomUUID(),
          customer_id: user.id,
          product_id: productId,
          rating,
          body: text,
          created_at: updated_at,
          updated_at,
        })
        .onConflictDoUpdate({
          target: [reviews.customer_id, reviews.product_id],
          set: { rating, body: text, updated_at },
        });
      await store.audit(user.id, 'review.save', productId, { rating });
    }, 'review:' + user.id);
  }
  const rows = await present(store, user, { productId });
  return {
    reviews: rows.slice(0, 100),
    ownReview: rows.find((r) => r.isOwn) || null,
    total: rows.length,
    average: rows.length ? Math.round((rows.reduce((n, r) => n + r.rating, 0) / rows.length) * 10) / 10 : 0,
  };
}

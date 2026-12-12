import {
  pgTable,
  text,
  varchar,
  integer,
  boolean,
  bigint,
  serial,
  primaryKey,
  unique,
  index,
  check,
  jsonb,
  customType,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

const id = () => text().primaryKey();
const timestamp = () => bigint({ mode: 'number' }).notNull();
const version = () => integer().notNull().default(1);
const customer = () =>
  text()
    .notNull()
    .references(() => customers.id);
const product = () =>
  text()
    .notNull()
    .references(() => products.id);
const request = () => ({ request_key: text().notNull().unique(), request_hash: text().notNull() });
const bytes = customType({ dataType: () => 'bytea' });

export const settings = pgTable('settings', { key: id(), value: text().notNull() });
export const customers = pgTable('customers', {
  id: id(),
  phone: text().notNull().unique(),
  name: text().notNull().default(''),
  created_at: timestamp(),
});
export const customer_carts = pgTable('customer_carts', {
  customer_id: text().primaryKey().references(() => customers.id),
  items: jsonb().notNull(),
  version: version(),
});
export const administrators = pgTable('administrators', { phone: id(), created_at: timestamp() });
export const sessions = pgTable('sessions', {
  digest: id(),
  customer_id: customer(),
  expires_at: timestamp(),
});
export const otp = pgTable(
  'otp',
  {
    id: id(),
    phone: text().notNull(),
    digest: text().notNull(),
    expires_at: timestamp(),
    attempts: integer().notNull().default(0),
    consumed: integer().notNull().default(0),
    created_at: timestamp(),
  },
  (t) => [index('otp_phone').on(t.phone, t.created_at)],
);
export const limits = pgTable('limits', { key: text().notNull(), created_at: timestamp() }, (t) => [
  index('limits_lookup').on(t.key, t.created_at),
]);
export const claims = pgTable(
  'claims',
  { resource_type: text().notNull(), resource_id: text().notNull(), customer_id: customer() },
  (t) => [primaryKey({ columns: [t.resource_type, t.resource_id, t.customer_id] })],
);
export const products = pgTable('products', {
  id: id(),
  payload: jsonb().notNull(),
  version: version(),
  updated_at: timestamp(),
  position: serial().notNull(),
});
export const variants = pgTable(
  'variants',
  {
    id: id(),
    product_id: product(),
    sku: text().notNull().unique(),
    size: text().notNull(),
    color_id: text().notNull(),
    color_name: text().notNull(),
    color_hex: text().notNull(),
    stock: integer().notNull(),
    price: integer(),
    active: integer().notNull().default(1),
    version: version(),
    position: serial().notNull(),
  },
  (t) => [unique().on(t.product_id, t.size, t.color_id), check('nonnegative_stock', sql`${t.stock} >= 0`)],
);
export const orders = pgTable(
  'orders',
  {
    id: id(),
    customer_id: customer(),
    ...request(),
    payload: jsonb().notNull(),
    status: text().notNull(),
    created_at: timestamp(),
  },
  (t) => [index('orders_customer').on(t.customer_id, t.created_at)],
);
export const payments = pgTable(
  'payments',
  {
    id: id(),
    order_id: text()
      .notNull()
      .references(() => orders.id),
    authority: text().unique(),
    provider: text().notNull(),
    status: text().notNull(),
    amount: bigint({ mode: 'number' }).notNull(),
    state: text().notNull(),
    redirect_url: text(),
    reference: text(),
    expires_at: timestamp(),
    processing_at: bigint({ mode: 'number' }),
    created_at: timestamp(),
    error: text(),
  },
  (t) => [
    check('positive_amount', sql`${t.amount} > 0`),
    index('payments_order').on(t.order_id, t.created_at),
  ],
);
export const reservations = pgTable(
  'reservations',
  {
    payment_id: text()
      .notNull()
      .references(() => payments.id),
    variant_id: text()
      .notNull()
      .references(() => variants.id),
    qty: integer().notNull(),
    expires_at: timestamp(),
    consumed: integer().notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.payment_id, t.variant_id] }),
    check('positive_qty', sql`${t.qty} > 0`),
    index('reservations_variant').on(t.variant_id, t.expires_at),
  ],
);
export const media = pgTable('media', {
  id: id(),
  file: text().notNull(),
  mime: text().notNull(),
  created_at: timestamp(),
  bytes: bytes(),
});
export const print_assets = pgTable('print_assets', {
  id: id(),
  owner: text().notNull(),
  record: jsonb().notNull(),
  original: bytes().notNull(),
  preview: bytes().notNull(),
}, (t) => [index('print_assets_owner').on(t.owner)]);
export const print_requests = pgTable('print_requests', {
  id: id(),
  owner: text().notNull(),
  receipt: jsonb().notNull(),
}, (t) => [index('print_requests_owner').on(t.owner)]);
export const audit = pgTable('audit', {
  id: id(),
  actor: text().notNull(),
  action: text().notNull(),
  resource: text().notNull(),
  details: jsonb().notNull(),
  created_at: timestamp(),
});
export const inventory_ledger = pgTable('inventory_ledger', {
  id: id(),
  variant_id: text().notNull(),
  delta: integer().notNull(),
  reason: text().notNull(),
  actor: text().notNull(),
  created_at: timestamp(),
});
export const expenses = pgTable('expenses', {
  id: id(),
  payload: jsonb().notNull(),
  version: version(),
  ...request(),
});
export const customer_favorites = pgTable(
  'customer_favorites',
  { customer_id: customer(), product_id: product(), created_at: timestamp() },
  (t) => [primaryKey({ columns: [t.customer_id, t.product_id] })],
);
export const product_reviews = pgTable(
  'product_reviews',
  {
    id: id(),
    customer_id: customer(),
    product_id: product(),
    rating: integer().notNull(),
    body: text().notNull(),
    created_at: timestamp(),
    updated_at: timestamp(),
  },
  (t) => [
    unique().on(t.customer_id, t.product_id),
    check('valid_rating', sql`${t.rating} BETWEEN 1 AND 5`),
    index('reviews_product').on(t.product_id, t.created_at),
  ],
);

const contentFields = () => ({
  id: id(),
  image: text().notNull(),
  seoTitle: varchar('seo_title', { length: 100 }).notNull().default(''),
  seoDescription: varchar('seo_description', { length: 200 }).notNull().default(''),
  published: boolean().notNull().default(false),
  featured: boolean().notNull().default(true),
  position: integer().notNull().default(0),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  version: version(),
});
export const categories = pgTable('categories', {
  ...contentFields(),
  name: text().notNull().unique(),
  cardTitle: text('card_title').notNull().default(''),
  subtitle: text().notNull().default(''),
  guide: text().notNull().default(''),
  articleId: text('article_id').notNull().default(''),
  tone: text().notNull().default('lilac'),
});
export const articles = pgTable('articles', {
  ...contentFields(),
  title: text().notNull(),
  tag: text().notNull().default(''),
  text: text().notNull(),
});

import { initTRPC, TRPCError } from '@trpc/server';
import {
  publishedContent,
  adminContent,
  articleInput,
  categoryInput,
  deleteInput,
  saveContent,
  deleteContent,
} from './content.mjs';
import { z } from 'zod';
import { publicCatalog, saveStorefront, storefrontInput } from './storefront.mjs';
import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { customer_carts, inventory_ledger } from './db/schema.js';
import { problem } from './commerce-store.mjs';
import { favoriteIds, saveFavorite, ownReviews, buyerReviews, productReviews } from './customer-features.mjs';
import { financeReport, saveExpense, createExternalOrder } from './finance.mjs';
import { decodeImage } from './print-files.mjs';
import { specVersion } from '../shared/print-spec.js';

const codes = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  429: 'TOO_MANY_REQUESTS',
  502: 'BAD_GATEWAY',
  503: 'SERVICE_UNAVAILABLE',
};
const t = initTRPC.create({
  isDev: false,
  errorFormatter({ shape, error }) {
    if (error.code === 'INTERNAL_SERVER_ERROR')
      return { ...shape, message: 'ارتباط با فروشگاه برقرار نشد؛ دوباره تلاش کن.' };
    if (error.cause instanceof z.ZodError)
      return { ...shape, message: 'اطلاعات واردشده معتبر نیست. لطفاً فیلدها را بررسی کن.' };
    return shape;
  },
});
const procedure = t.procedure.use(async ({ next }) => {
  const result = await next();
  if (!result.ok) {
    const cause = result.error.cause;
    if (cause?.status && codes[cause.status])
      throw new TRPCError({ code: codes[cause.status], message: cause.message, cause });
  }
  return result;
});
const signedIn = procedure.use(({ ctx, next }) => {
  ctx.auth.require(ctx.user);
  return next();
});
const customer = signedIn.use(({ ctx, next }) => {
  if (ctx.user.role !== 'customer') problem('این بخش مخصوص حساب مشتری است.', 403);
  return next();
});
const admin = signedIn.use(({ ctx, next }) => {
  ctx.auth.requireAdmin(ctx.user);
  return next();
});
const id = z
  .string()
  .regex(/^[a-z0-9-]+$/)
  .max(80);
const orderId = z.string().regex(/^LC-[A-F0-9]{16}$/);
const fields = z.record(z.string(), z.unknown());
const line = z.looseObject({
  qty: z.number().int().min(1).max(10),
  size: z.string(),
  productId: z.string().optional(),
  variantId: z.string().optional(),
  custom: z
    .looseObject({
      kind: z.enum(['hoodies', 'sweatshirts']),
      colorId: z.string(),
      schemaVersion: z.literal(3),
      placements: z
        .array(z.looseObject({ slotId: z.string(), assetId: z.string(), widthCm: z.number().positive() }))
        .min(1)
        .max(16),
    })
    .optional(),
});
const cart = z.looseObject({ items: z.array(line).min(1).max(30) });
const checkout = cart.extend({ customer: fields, idempotencyKey: z.string(), confirmed: z.literal(true) });
const savedCart = z.object({
  version: z.number().int().nonnegative(),
  items: z.array(z.object({
    key: z.string().min(1).max(160),
    id,
    variantId: z.string().min(1).max(160),
    size: z.string().max(80),
    qty: z.number().int().min(1).max(10),
    custom: z.looseObject({
      schemaVersion: z.literal(3),
      kind: z.enum(['hoodies', 'sweatshirts']),
      colorId: z.string().max(80),
      colorName: z.string().max(100),
      model: z.looseObject({ name: z.string().max(200), image: z.string().max(200) }),
    }).optional(),
  })).max(30).refine(items => new Set(items.map(item => item.key)).size === items.length),
});
const credentials = z.object({
  phone: z.string(),
  code: z.union([z.string(), z.number()]),
  challengeId: z.string().optional(),
});
function login(purpose) {
  const verify = (demo) =>
    procedure.input(credentials).mutation(async ({ ctx, input }) => {
      const { auth, req, res, files, owner } = ctx;
      const user = demo
        ? await auth.verifyDemo(input, req, res, purpose)
        : await auth.verify(input, req, res, purpose);
      if (purpose === 'customer') await files.claimLegacy(owner, user.id);
      return { customer: user };
    });
  return {
    request: procedure
      .input(z.object({ phone: z.string() }))
      .mutation(({ ctx, input }) =>
        ctx.auth.request(input.phone, ctx.req.socket.remoteAddress || 'local', purpose),
      ),
    verify: verify(false),
    demo: verify(true),
  };
}
export const appRouter = t.router({
  health: procedure.query(async ({ ctx }) => {
    await ctx.store.db.execute(sql`SELECT 1`);
    return { ok: true, specVersion };
  }),
  catalog: procedure.query(async ({ ctx }) => publicCatalog({
    ...(await ctx.commerce.settings()),
    products: await ctx.store.products(),
    ...(await publishedContent(ctx.store)),
  })),
  auth: t.router({
    ...login('customer'),
    admin: t.router(login('admin')),
    session: procedure.query(({ ctx }) => ({ customer: ctx.user, mode: ctx.auth.sms.mode })),
    logout: procedure.mutation(async ({ ctx }) => {
      await ctx.auth.logout(ctx.req, ctx.res);
      return { ok: true };
    }),
    profile: customer
      .input(z.object({ name: z.string() }))
      .mutation(async ({ ctx, input }) => ({ customer: await ctx.auth.update(ctx.user, input) })),
  }),
  favorites: t.router({
    list: customer.query(({ ctx }) => favoriteIds(ctx.store, ctx.user)),
    save: customer
      .input(z.object({ productId: id, saved: z.boolean() }))
      .mutation(({ ctx, input }) => saveFavorite(ctx.store, ctx.user, input)),
  }),
  cart: t.router({
    get: customer.query(async ({ ctx }) => {
      const [saved] = await ctx.store.db.select({
        items: customer_carts.items,
        version: customer_carts.version,
      }).from(customer_carts).where(eq(customer_carts.customer_id, ctx.user.id));
      return saved ?? { items: [], version: 0 };
    }),
    save: customer.input(savedCart).mutation(async ({ ctx, input }) => {
      const { items, version } = input;
      if (Buffer.byteLength(JSON.stringify(items)) > 512 * 1024)
        problem('حجم طرح‌های سبد بیش از حد مجاز است.', 413);
      const [saved] = version === 0
        ? await ctx.store.db.insert(customer_carts).values({ customer_id: ctx.user.id, items })
          .onConflictDoNothing().returning()
        : await ctx.store.db.update(customer_carts).set({ items, version: version + 1 })
          .where(and(eq(customer_carts.customer_id, ctx.user.id), eq(customer_carts.version, version)))
          .returning();
      if (!saved) problem('سبد خرید تغییر کرده است. دوباره تلاش کن.', 409);
      return { items: saved.items, version: saved.version };
    }),
  }),
  reviews: t.router({
    buyers: procedure.query(({ ctx }) => buyerReviews(ctx.store, ctx.user)),
    mine: customer.query(({ ctx }) => ownReviews(ctx.store, ctx.user)),
    product: procedure.input(id).query(({ ctx, input }) => productReviews(ctx.store, ctx.user, input)),
    save: customer
      .input(
        z.object({
          productId: id,
          rating: z.number().int().min(1).max(5),
          text: z.string().trim().min(5).max(1500),
        }),
      )
      .mutation(({ ctx, input }) => productReviews(ctx.store, ctx.user, input.productId, input)),
  }),
  quote: procedure.input(cart).mutation(({ ctx, input }) => ctx.commerce.quote(input, ctx.loadAsset)),
  checkout: customer
    .input(checkout)
    .mutation(({ ctx, input }) => ctx.commerce.checkout(input, ctx.user, ctx.loadAsset)),
  upload: procedure
    .input(z.object({ original: z.string(), preview: z.string(), fileName: z.string().optional() }))
    .mutation(({ ctx, input }) => ctx.files.upload(input, ctx.owner, ctx.user)),
  orders: t.router({
    list: procedure.query(({ ctx }) => ctx.files.legacyOrders(ctx.owner, ctx.user)),
    detail: procedure
      .input(z.string().regex(/^L[CS]-[A-F0-9]{16}$/))
      .query(async ({ ctx, input }) =>
        input.startsWith('LS-')
          ? ctx.files.legacyOrders(ctx.owner, ctx.user, input)
          : ctx.store.receipt(await ctx.commerce.orderFor(input, ctx.user)),
      ),
    pay: customer
      .input(z.object({ id: orderId, provider: z.string().optional(), expectedTotal: z.number().optional() }))
      .mutation(({ ctx, input }) => ctx.payments.start(input.id, ctx.user, input)),
    retry: signedIn.input(orderId).mutation(({ ctx, input }) => ctx.payments.retry(input, ctx.user)),
    legacyCreate: procedure
      .input(fields)
      .mutation(({ ctx, input }) => ctx.files.legacyCreate(input, ctx.owner, ctx.user,
        (body) => {
          // Keep the original key order for legacy request hashes before validating a new order.
          const parsed = cart.safeParse(body);
          if (!parsed.success) problem('مشخصات محصول یا طرح چاپ معتبر نیست.');
          return ctx.commerce.quote(parsed.data, ctx.loadAsset);
        })),
  }),
  admin: t.router({
    saveStorefront: admin.input(storefrontInput).mutation(({ctx,input}) => saveStorefront(ctx.store,ctx.user.id,input)),
    content: admin.query(({ ctx }) => adminContent(ctx.store)),
    saveArticle: admin
      .input(articleInput)
      .mutation(({ ctx, input }) => saveContent(ctx.store, ctx.user.id, 'article', input)),
    saveCategory: admin
      .input(categoryInput)
      .mutation(({ ctx, input }) => saveContent(ctx.store, ctx.user.id, 'category', input)),
    deleteContent: admin
      .input(deleteInput)
      .mutation(({ ctx, input }) => deleteContent(ctx.store, ctx.user.id, input)),
    products: admin.query(({ ctx }) => ctx.store.products(true)),
    product: admin.input(id).query(async ({ ctx, input }) => {
      const product = await ctx.store.product(input, { admin: true });
      if (!product) problem('محصول پیدا نشد.', 404);
      return product;
    }),
    saveProduct: admin
      .input(
        z.object({
          id: id.optional(),
          data: z.looseObject({
            name: z.string(),
            variants: z.array(fields).min(1).max(100),
            price: z.number().int(),
          }),
        }),
      )
      .mutation(({ ctx, input }) => ctx.store.saveProduct(input.data, ctx.user.id, input.id)),
    changeProduct: admin
      .input(
        z.object({
          id,
          version: z.number().int(),
          action: z.enum(['visibility', 'archive', 'restore', 'feature']),
        }),
      )
      .mutation(({ ctx, input }) => ctx.commerce.changeProduct(input.id, input, ctx.user)),
    media: admin
      .input(z.object({ image: z.string() }))
      .mutation(({ ctx, input }) => ctx.commerce.saveMedia(input, ctx.user, decodeImage)),
    settings: admin.query(({ ctx }) => ctx.commerce.settings()),
    saveSettings: admin
      .input(
        z.object({
          pricing: fields.optional(),
          shippingMode: z.enum(['fixed', 'recipient']).optional(),
          shippingFee: z.number().int().optional(),
        }),
      )
      .mutation(({ ctx, input }) => ctx.commerce.saveSettings(input, ctx.user)),
    orders: admin.query(({ ctx }) => ctx.store.orders()),
    changeOrder: admin
      .input(
        z.object({
          id: orderId,
          action: z.enum(['settle', 'approve-production', 'fulfill', 'quote', 'cancel']),
          data: fields,
        }),
      )
      .mutation(({ ctx, input }) => ctx.commerce.changeOrder(input.id, input.action, input.data, ctx.user)),
    inventory: admin.query(({ ctx }) =>
      ctx.store.db.select().from(inventory_ledger).where(ne(inventory_ledger.reason,'demo_initial_stock')).orderBy(desc(inventory_ledger.created_at)).limit(300),
    ),
    finance: admin.input(z.string().nullish()).query(({ ctx, input }) => financeReport(ctx.store, input)),
    saveExpense: admin
      .input(
        z.object({
          id: z.string().uuid().optional(),
          data: z.looseObject({
            amount: z.number().int(),
            category: z.string(),
            date: z.string(),
            title: z.string(),
          }),
        }),
      )
      .mutation(({ ctx, input }) => saveExpense(ctx.store, input.data, ctx.user.id, input.id)),
    externalOrder: admin
      .input(
        z.looseObject({
          customer: fields,
          items: z.array(fields).min(1).max(30),
          channel: z.string(),
          paid: z.boolean(),
          adjustStock: z.boolean(),
        }),
      )
      .mutation(({ ctx, input }) => createExternalOrder(ctx.store, input, ctx.user.id)),
  }),
});

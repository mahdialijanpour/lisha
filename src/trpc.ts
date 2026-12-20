import { createTRPCClient, httpLink, type TRPCLink } from '@trpc/client';
import { observable } from '@trpc/server/observable';
import type { appRouter } from '../server/router.mjs';
import { announceCatalogChange, showToast, type ToastMessage } from './toast-events';

type Payload = {
  status?: string;
  published?: boolean;
  paymentStatus?: string;
  payments?: { status: string }[];
  refundRequired?: boolean;
  redirectUrl?: string;
};
type Input = { action?: string; pricing?: unknown; saved?: boolean; data?: { voided?: boolean } };

const successMessages: Record<string, string> = {
  'auth.request': 'درخواست کد ورود ثبت شد.',
  'auth.admin.request': 'درخواست کد ورود مدیریت ثبت شد.',
  'auth.verify': 'وارد حساب مشتری شدی.',
  'auth.demo': 'وارد حساب مشتری شدی.',
  'auth.admin.verify': 'وارد پنل مدیریت شدی.',
  'auth.admin.demo': 'وارد پنل مدیریت شدی.',
  'auth.logout': 'از حساب خارج شدی.',
  'auth.profile': 'اطلاعات حساب ذخیره شد.',
  'cart.save': 'سبد خرید به‌روز شد.',
  'reviews.save': 'نظرت ذخیره شد.',
  checkout: 'سفارش با موفقیت ثبت شد.',
  upload: 'فایل طرح بارگذاری شد.',
  'orders.legacyCreate': 'درخواست چاپ ثبت شد.',
  'admin.deleteContent': 'محتوا حذف شد.',
  'admin.media': 'تصویر بارگذاری شد.',
  'admin.externalOrder': 'سفارش خارج از سایت ثبت شد.',
  'admin.saveStorefront': 'تغییرات ویترین ذخیره شد.',
};

const catalogMutations = new Set([
  'admin.saveProduct', 'admin.changeProduct', 'admin.saveStorefront',
  'admin.saveCategory', 'admin.saveArticle', 'admin.deleteContent',
  'admin.saveSettings', 'admin.externalOrder', 'admin.changeOrder', 'orders.retry',
]);

function outcome(path: string, input: Input | undefined, data: Payload | undefined): ToastMessage {
  if (path === 'orders.pay') return data?.redirectUrl
    ? { tone: 'success', message: 'درگاه پرداخت آماده است.' }
    : { tone: 'warning', message: 'وضعیت پرداخت را در سفارش بررسی کن.' };
  if (path === 'orders.retry') {
    if (data?.refundRequired || data?.status === 'paid_stock_issue')
      return { tone: 'warning', message: 'نتیجهٔ پرداخت نیاز به پیگیری دارد.' };
    if (data?.paymentStatus === 'paid')
      return { tone: 'success', message: 'پرداخت تأیید شد.' };
    if (data?.payments?.[0]?.status === 'failed')
      return { tone: 'error', message: 'پرداخت انجام نشد.' };
    return { tone: 'warning', message: 'پرداخت هنوز تأیید نشده است.' };
  }
  if (path === 'admin.saveProduct') {
    if (data?.status === 'draft') return { tone: 'warning', message: 'محصول به‌عنوان پیش‌نویس ذخیره شد.' };
    if (data?.status === 'archived') return { tone: 'success', message: 'محصول در آرشیو ذخیره شد.' };
    return { tone: 'success', message: 'محصول و موجودی ذخیره شدند.' };
  }
  if (path === 'admin.changeProduct') {
    if (input?.action === 'archive') return { tone: 'success', message: 'محصول از فروشگاه برداشته شد.' };
    if (input?.action === 'restore') return { tone: 'warning', message: 'محصول به پیش‌نویس‌ها برگشت. برای نمایش، منتشرش کن.' };
    if (input?.action === 'feature') return { tone: 'success', message: 'انتخاب محصول برای صفحهٔ اصلی به‌روز شد.' };
    return { tone: 'success', message: data?.status === 'active' ? 'محصول منتشر شد.' : 'محصول از نمایش خارج شد.' };
  }
  if (path === 'admin.changeOrder') {
    const messages: Record<string, string> = {
      settle: 'دریافت وجه ثبت شد.',
      'approve-production': 'چاپ برای تولید تأیید شد.',
      fulfill: 'وضعیت ارسال سفارش به‌روز شد.',
      quote: 'هزینه‌های سفارش ذخیره شدند.',
      cancel: 'سفارش لغو شد.',
    };
    return { tone: 'success', message: messages[input?.action ?? ''] || 'تغییرات سفارش ذخیره شد.' };
  }
  if (path === 'admin.saveSettings') return { tone: 'success', message: input?.pricing ? 'تعرفهٔ چاپ ذخیره شد.' : 'تنظیمات ارسال ذخیره شد.' };
  if (path === 'admin.saveCategory') return { tone: 'success', message: data?.published ? 'دسته‌بندی ذخیره شد و در سایت نمایش داده می‌شود.' : 'دسته‌بندی با وضعیت پنهان ذخیره شد.' };
  if (path === 'admin.saveArticle') return { tone: 'success', message: data?.published ? 'نوشته ذخیره و منتشر شد.' : 'پیش‌نویس نوشته ذخیره شد.' };
  if (path === 'admin.saveExpense') return { tone: 'success', message: input?.data?.voided ? 'هزینه باطل شد.' : 'تغییرات هزینه ثبت شد.' };
  if (path === 'favorites.save') return { tone: 'success', message: input?.saved ? 'به علاقه‌مندی‌ها اضافه شد.' : 'از علاقه‌مندی‌ها برداشته شد.' };
  return { tone: 'success', message: successMessages[path] || 'عملیات انجام شد.' };
}

const feedbackLink: TRPCLink<typeof appRouter> = () => ({ op, next }) =>
  observable(observer => {
    const subscription = next(op).subscribe({
      next(result) {
        if (op.type === 'mutation' && op.path !== 'quote' && 'data' in result.result) {
          const feedback = outcome(op.path, op.input as Input | undefined, result.result.data as Payload);
          showToast(feedback.message, feedback.tone);
          if (catalogMutations.has(op.path)) announceCatalogChange();
        }
        if (op.type === 'query' && typeof op.context.successMessage === 'string' && 'data' in result.result)
          showToast(op.context.successMessage);
        observer.next(result);
      },
      error(error) {
        const code = error.data?.code;
        // Cart conflicts are retried by useCart before notifying the customer.
        if (!op.signal?.aborted && !(op.path === 'cart.save' && code === 'CONFLICT')) {
          const message = error.data ? error.message : 'پاسخ فروشگاه دریافت نشد. اتصال را بررسی کن و دوباره تلاش کن.';
          showToast(message, code === 'CONFLICT' || code === 'TOO_MANY_REQUESTS' ? 'warning' : 'error');
        }
        observer.error(error);
      },
      complete() { observer.complete(); },
    });
    return () => subscription.unsubscribe();
  });

export const trpc = createTRPCClient<typeof appRouter>({
  links: [feedbackLink, httpLink({
    url: '/api/trpc',
    fetch: (url, options) => fetch(url, { ...options, cache: 'no-store' }),
  })],
});

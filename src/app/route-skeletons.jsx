import { PageSkeleton } from '../loading-state';

function RouteSkeleton({ variant, label }) {
  return <section className="wrap skeleton-page"><PageSkeleton variant={variant} label={label} /></section>;
}

export function HomeLoading() {
  return <RouteSkeleton variant="home" label="در حال دریافت صفحهٔ اصلی" />;
}

export function CatalogLoading() {
  return <RouteSkeleton variant="products" label="در حال دریافت محصولات" />;
}

export function ProductLoading() {
  return <RouteSkeleton variant="product" label="در حال دریافت جزئیات محصول" />;
}

export function AccountLoading() {
  return <RouteSkeleton variant="login" label="در حال بررسی ورود" />;
}

export function CartLoading() {
  return <RouteSkeleton variant="cart" label="در حال دریافت سبد خرید" />;
}

export function CheckoutLoading() {
  return <RouteSkeleton variant="checkout" label="در حال آماده‌سازی تسویه‌حساب" />;
}

export function StudioLoading() {
  return <RouteSkeleton variant="studio" label="در حال آماده‌سازی کارگاه چاپ" />;
}

export function JournalLoading() {
  return <RouteSkeleton variant="journal" label="در حال دریافت نوشته‌ها" />;
}

export function ContentLoading() {
  return <RouteSkeleton variant="article" label="در حال دریافت محتوای صفحه" />;
}

export function ReviewsLoading() {
  return <RouteSkeleton variant="reviews" label="در حال دریافت نظرها" />;
}

export function PaymentLoading() {
  return <RouteSkeleton variant="list" label="در حال دریافت وضعیت پرداخت" />;
}

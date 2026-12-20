import { PageSkeleton } from '../../../loading-state';

export default function Loading() {
  return <section className="wrap admin-login-page admin-login-loading" aria-label="ورود مدیریت">
    <PageSkeleton variant="login" label="در حال بررسی دسترسی مدیریت" />
  </section>;
}

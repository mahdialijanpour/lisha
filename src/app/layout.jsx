import { connection } from 'next/server';
import { getCatalog } from './catalog';
import { Storefront } from '../main';
import '../styles.css';
import '../refinements.css';
import '../shopping.css';
import '../branding.css';
import '../header.css';
import '../pricing.css';
import '../custom-studio.css';
import '../multi-print.css';
import '../photo-print.css';
import '../commerce.css';
import '../checkout.css';
import '../admin-finance.css';
import '../customer.css';
import '../admin-content.css';
import '../home.css';
import '../loading.css';
import '../toasts.css';
import '../admin-login.css';

export const metadata = {
  title: { default: 'لیشا', template: '%s | لیشا' },
  icons: { icon: '/favicon.svg' },
};
export const viewport = { themeColor: '#8c65d6' };
export default async function Layout({ children }) {
  await connection();
  const catalog = await getCatalog();
  return (
    <html lang="fa" dir="rtl" data-scroll-behavior="smooth">
      <body>
        <div id="root">
          <Storefront initialCatalog={catalog}>{children}</Storefront>
        </div>
      </body>
    </html>
  );
}

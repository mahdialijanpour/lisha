import { FAQPage } from '../../main';
import { catalogMetadata } from '../../seo';
import { getCatalog } from '../catalog';

export async function generateMetadata() {
  return catalogMetadata('/faq/', await getCatalog());
}

export default function Page() {
  return <FAQPage />;
}

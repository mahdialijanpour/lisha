import { Shop } from '../../main';
import { catalogMetadata } from '../../seo';
import { getCatalog } from '../catalog';

export async function generateMetadata({ searchParams }) {
  return catalogMetadata('/shop/', await getCatalog(), { noindex: !!(await searchParams).q });
}

export default function Page() {
  return <Shop />;
}

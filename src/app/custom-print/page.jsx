import { Custom } from '../../main';
import { catalogMetadata } from '../../seo';
import { getCatalog } from '../catalog';

export async function generateMetadata({ searchParams }) {
  return catalogMetadata('/custom-print/', await getCatalog(), { noindex: !!(await searchParams).design });
}

export default function Page() {
  return <Custom />;
}

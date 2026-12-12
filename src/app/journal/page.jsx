import { Journal } from '../../main';
import { catalogMetadata } from '../../seo';
import { getCatalog } from '../catalog';

export async function generateMetadata() {
  return catalogMetadata('/journal/', await getCatalog());
}

export default function Page() {
  return <Journal />;
}

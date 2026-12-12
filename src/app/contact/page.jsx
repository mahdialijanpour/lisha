import { Contact } from '../../main';
import { catalogMetadata } from '../../seo';
import { getCatalog } from '../catalog';

export async function generateMetadata() {
  return catalogMetadata('/contact/', await getCatalog());
}

export default function Page() {
  return <Contact />;
}

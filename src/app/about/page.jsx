import { About } from '../../main';
import { catalogMetadata } from '../../seo';
import { getCatalog } from '../catalog';

export async function generateMetadata() {
  return catalogMetadata('/about/', await getCatalog());
}

export default function Page() {
  return <About />;
}

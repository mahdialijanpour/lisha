import { Terms } from '../../main';
import { catalogMetadata } from '../../seo';
import { getCatalog } from '../catalog';

export async function generateMetadata() {
  return catalogMetadata('/terms-and-condition/', await getCatalog());
}

export default function Page() {
  return <Terms />;
}

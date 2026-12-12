import { Reviews } from '../../main';
import { catalogMetadata } from '../../seo';
import { getCatalog, getBuyerReviews } from '../catalog';

export async function generateMetadata() {
  return catalogMetadata('/reviews/', await getCatalog(), { reviewCount: (await getBuyerReviews()).total });
}

export default async function Page() {
  const { reviews } = await getBuyerReviews();
  return <Reviews initialReviews={reviews} />;
}

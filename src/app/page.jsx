import { Home } from '../main';
import { homepageData, catalogMetadata } from '../seo';
import { StructuredData } from '../structured-data';
import { getCatalog, getBuyerReviews } from './catalog';

export async function generateMetadata() {
  return catalogMetadata('/', await getCatalog());
}

export default async function Page() {
  const [catalog, { reviews }] = await Promise.all([getCatalog(), getBuyerReviews()]);
  return (
    <>
      <StructuredData data={homepageData(catalog)} />
      <Home initialReviews={reviews.slice(0, 3)} />
    </>
  );
}

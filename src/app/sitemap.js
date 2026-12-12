import { getCatalog, getBuyerReviews } from './catalog';
import { sitemapEntries } from '../seo';

export const dynamic = 'force-dynamic';

export default async function sitemap() {
  const [catalog, reviews] = await Promise.all([getCatalog(), getBuyerReviews()]);
  return sitemapEntries(catalog, reviews.total);
}

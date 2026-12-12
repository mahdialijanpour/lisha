import { cache } from 'react';
import { notFound } from 'next/navigation';
import { getApi } from '../../../../server/api.mjs';
import { publishedEntry } from '../../../../server/content.mjs';
import { Article } from '../../../article';
import { articleData, entryMetadata } from '../../../seo';
import { StructuredData } from '../../../structured-data';
import { getCatalog, getBuyerReviews } from '../../catalog';

const resolveEntry = cache(async (id) => {
  const { store } = await getApi();
  const entry = await publishedEntry(store, 'article', id);
  if (!entry) notFound();
  return entry;
});
export async function generateMetadata({ params }) {
  const item = await resolveEntry((await params).id);
  return entryMetadata('article', item);
}
export default async function Page({ params }) {
  const item = await resolveEntry((await params).id);
  const catalog = await getCatalog();
  const reviewCount = item.text.includes('](/reviews/)') ? (await getBuyerReviews()).total : 0;
  return (
    <>
      <StructuredData data={articleData(item, catalog.storefront)} />
      <Article article={item} catalog={catalog} reviewCount={reviewCount} />
    </>
  );
}

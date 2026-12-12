import { notFound } from 'next/navigation';
import { getCatalog } from '../../catalog';
import { Shop } from '../../../main';
import { collectionData, entryMetadata, hasCollectionPage, isReady, isPublished } from '../../../seo';
import { StructuredData } from '../../../structured-data';

async function findCategory(params) {
  const { category: id } = await params;
  const { categories, products, articles } = await getCatalog();
  const category = categories.find((c) => isPublished(c) && c.id === id);
  if (!category) notFound();
  return { category, articles, products: products.filter((p) => isReady(p) && p.category === id) };
}

export async function generateMetadata({ params, searchParams }) {
  const { category, products, articles } = await findCategory(params);
  return entryMetadata('category', category, {
    empty: !products.length,
    noindex: !hasCollectionPage(category, products, articles) || !!(await searchParams).q,
  });
}

export default async function Page({ params, searchParams }) {
  const { category, products } = await findCategory(params);
  return (
    <>
      {!(await searchParams).q && <StructuredData data={collectionData(category, products)} />}
      <Shop />
    </>
  );
}

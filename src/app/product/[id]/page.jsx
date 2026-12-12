import { notFound } from 'next/navigation';
import { getApi } from '../../../../server/api.mjs';
import { productReviews } from '../../../../server/customer-features.mjs';
import { getCatalog } from '../../catalog';
import { Product } from '../../../main';
import { entryMetadata, productData, isReady } from '../../../seo';
import { StructuredData } from '../../../structured-data';

async function findProduct(params) {
  const { id } = await params;
  const { products, categories, storefront } = await getCatalog();
  const product = products.find((p) => isReady(p) && p.id === id);
  if (!product) notFound();
  return { product, storefront, category: categories.find((c) => c.id === product.category) };
}

export async function generateMetadata({ params }) {
  const { product } = await findProduct(params);
  return entryMetadata('product', product);
}

export default async function Page({ params }) {
  const { product, category, storefront } = await findProduct(params);
  const reviews = await productReviews((await getApi()).store, null, product.id);
  return (
    <>
      <StructuredData data={productData(product, category, reviews, storefront)} />
      <Product key={product.id} initialProduct={product} initialReviews={reviews} />
    </>
  );
}

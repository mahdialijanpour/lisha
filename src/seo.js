import { printingEnabled, printableGarments } from '../shared/print-spec.js';
import { summary, searchCopy } from './search-copy.js';

// The public catalogue already omits private rows. Keep this boundary when
// deriving links from an admin preview or an older catalogue snapshot, too.
export const isPublished = (row) => row.published !== false;
export const isReady = (p) => p.type === 'ready' && (p.status == null || p.status === 'active');

export function sitePages(catalog = {}, reviewCount = 0) {
  const { products = [], categories = [], articles = [], pricing, storefront = {} } = catalog;
  const posts = articles.filter(isPublished);
  const items = products.filter(isReady);
  const names = categories
    .filter((c) => isPublished(c) && items.some((p) => p.category === c.id))
    .map((c) => c.name)
    .filter(Boolean);
  const listing = summary(storefront.shopIntro || names.join('، '));
  const firstSlide = storefront.slides?.[0];
  const pages = {
    '/': {
      title: storefront.seoTitle || storefront.homeTitle || 'فروشگاه لیشا',
      description: storefront.seoDescription || summary(firstSlide?.description || storefront.about) || listing,
      image: firstSlide?.image || storefront.logo,
    },
    '/shop/': {
      title: 'فروشگاه' + (names.length ? ' ' + names.slice(0, 3).join('، ') : ''),
      description: listing,
      image: items.find((p) => p.image)?.image || storefront.logo,
    },
  };
  if (printingEnabled(products, pricing)) {
    const models = printableGarments(products);
    pages['/custom-print/'] = {
      title: 'چاپ دلخواه',
      description: summary('طراحی و سفارش چاپ روی ' + models.map((p) => p.name).join('، ')),
      image: models.find((p) => p.image)?.image,
    };
  }
  if (posts.length) pages['/journal/'] = {
    title: storefront.journalTitle || 'دفترچهٔ لیشا',
    description: summary(storefront.journalIntro || posts.map((a) => a.title).join(' · ')),
    image: posts[0].image,
  };
  if (storefront.about) pages['/about/'] = {
    title: storefront.storyTitle || 'دربارهٔ لیشا',
    description: summary(storefront.about),
    image: storefront.aboutImage,
  };
  if (storefront.faqs?.length) pages['/faq/'] = {
    title: 'پرسش‌های متداول',
    description: summary(storefront.faqs.map((f) => f.question).join(' ')),
  };
  if (storefront.contact || storefront.links?.length) pages['/contact/'] = {
    title: 'ارتباط با فروشگاه لیشا',
    description: summary(storefront.contact || storefront.links?.map((link) => link.label).join('، ')),
  };
  if (reviewCount > 0) pages['/reviews/'] = {
    title: 'نظر خریداران محصولات لیشا',
    description: 'تجربهٔ خریداران را به تفکیک محصول بخوان.',
  };
  if (storefront.terms) pages['/terms-and-condition/'] = {
    title: 'شرایط خرید از لیشا',
    description: summary(storefront.terms),
  };
  return pages;
}

export function siteUrl(path = '/') {
  // Use only the configured origin, never an untrusted request header.
  const base = process.env.LISHA_PUBLIC_URL || 'http://127.0.0.1:' + (Number(process.env.PORT) || 5173);
  return new URL(path, new URL(base).origin).href;
}

const imageUrl = (image) => siteUrl(image.startsWith('/') ? image : '/assets/' + image);

export const privateRobots = { index: false, follow: false };
export function catalogMetadata(path, catalog, { noindex = false, reviewCount = 0 } = {}) {
  const page = sitePages(catalog, reviewCount)[path];
  if (!page) return { title: { absolute: 'لیشا' }, robots: { index: false, follow: true } };
  return pageMetadata(path, page, { noindex });
}

export function pageMetadata(path, copy, { noindex = false, article = false } = {}) {
  const { title, description, image } = copy;
  const url = siteUrl(path);
  const social = {
    title: title.includes('لیشا') ? title : title + ' | لیشا',
    description: description || undefined,
    ...(image ? { images: [{ url: imageUrl(image), alt: title }] } : {}),
  };
  return {
    title: { absolute: social.title },
    description: social.description,
    alternates: { canonical: url },
    robots: { index: !noindex, follow: true, 'max-image-preview': 'large' },
    openGraph: { ...social, url, type: article ? 'article' : 'website', siteName: 'لیشا', locale: 'fa_IR' },
    twitter: { ...social, card: image ? 'summary_large_image' : 'summary' },
  };
}

export function entryPath(kind, id) {
  const segment = { article: 'journal', product: 'product', category: 'product-category' }[kind];
  return '/' + segment + '/' + id + '/';
}

export function entryMetadata(kind, entry, { noindex = false, empty = false } = {}) {
  return pageMetadata(
    entryPath(kind, entry.id),
    { ...searchCopy(kind, entry, { empty }), image: entry.image },
    { noindex, article: kind === 'article' },
  );
}

export function hasCollectionPage(category, products, articles = []) {
  return isPublished(category) && !!(
    category.guide?.trim() ||
    (category.articleId && articles.some((a) => isPublished(a) && a.id === category.articleId)) ||
    products.some((p) => isReady(p) && p.category === category.id)
  );
}

export function publicEntries(catalog = {}, reviewCount = 0) {
  const { products = [], categories = [], articles = [] } = catalog;
  const entries = Object.keys(sitePages(catalog, reviewCount)).map((path) => ({ path }));
  for (const [kind, items] of [
    ['category', categories.filter((c) => hasCollectionPage(c, products, articles))],
    ['article', articles.filter(isPublished)],
    ['product', products.filter(isReady)],
  ]) {
    for (const item of items) entries.push({ path: entryPath(kind, item.id), image: item.image });
  }
  return entries;
}

export function sitemapEntries(catalog, reviewCount = 0) {
  return publicEntries(catalog, reviewCount).map(({ path, image }) => ({
    url: siteUrl(path),
    ...(image ? { images: [imageUrl(image)] } : {}),
  }));
}

const business = (storefront) => ({
  '@type': 'Organization',
  '@id': siteUrl('/#store'),
  name: 'لیشا',
  alternateName: 'Lisha Space',
  url: siteUrl(),
  logo: storefront?.logo ? imageUrl(storefront.logo) : undefined,
});
export function homepageData(catalog) {
  return [
    business(catalog?.storefront),
    {
      '@type': 'WebSite',
      '@id': siteUrl('/#website'),
      url: siteUrl(),
      name: 'لیشا',
      alternateName: 'Lisha Space',
      inLanguage: 'fa-IR',
      publisher: { '@id': siteUrl('/#store') },
    },
  ];
}

function breadcrumbs(links) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: links.map(([name, path], i) => ({
      '@type': 'ListItem',
      name,
      position: i + 1,
      item: siteUrl(path),
    })),
  };
}

export function articleData(entry, storefront) {
  const path = entryPath('article', entry.id);
  return [
    {
      '@type': 'BlogPosting',
      headline: entry.title,
      description: searchCopy('article', entry).description,
      mainEntityOfPage: siteUrl(path),
      url: siteUrl(path),
      inLanguage: 'fa-IR',
      author: business(storefront),
      publisher: business(storefront),
      image: entry.image ? [imageUrl(entry.image)] : undefined,
      articleSection: entry.tag || undefined,
      datePublished: entry.createdAt > 1e12 ? new Date(entry.createdAt).toISOString() : undefined,
    },
    breadcrumbs([
      ['خانه', '/'],
      ['دفترچهٔ لیشا', '/journal/'],
      [entry.title, path],
    ]),
  ];
}

export function productData(product, category, reviews, storefront) {
  const path = entryPath('product', product.id);
  const variants = (product.variants || []).filter((v) => v.active !== false);
  const initial = variants.find((v) => v.available > 0) ?? variants[0];
  const links = [['فروشگاه', '/shop/']];
  if (category && isPublished(category)) links.push([category.name, entryPath('category', category.id)]);
  return [
    {
      '@type': 'Product',
      name: product.name,
      url: siteUrl(path),
      image: product.image ? [imageUrl(product.image)] : undefined,
      description: product.description || product.subtitle || searchCopy('product', product).description,
      category: category?.name,
      sku: initial?.sku || product.id,
      aggregateRating: reviews?.total
        ? {
            '@type': 'AggregateRating',
            ratingValue: reviews.average,
            reviewCount: reviews.total,
            bestRating: 5,
          }
        : undefined,
      offers: {
        '@type': 'Offer',
        url: siteUrl(path),
        priceCurrency: 'IRR',
        // Prices shown in the shop are in toman. The ISO currency is rial.
        price: (initial?.price ?? product.price) * 10,
        availability: 'https://schema.org/' + (initial?.available ? 'InStock' : 'OutOfStock'),
        seller: business(storefront),
      },
    },
    breadcrumbs([...links, [product.name, path]]),
  ];
}

export function collectionData(category, products) {
  const path = entryPath('category', category.id);
  const data = [
    breadcrumbs([
      ['خانه', '/'],
      ['فروشگاه', '/shop/'],
      [category.name, path],
    ]),
  ];
  const items = products.filter((p) => isReady(p) && p.category === category.id);
  if (items.length) {
    data.push({
      '@type': 'ItemList',
      name: category.name,
      url: siteUrl(path),
      itemListElement: items.map((p, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        url: siteUrl(entryPath('product', p.id)),
        name: p.name,
      })),
    });
  }
  return data;
}

export function jsonLd(data) {
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': data }).replace(/</g, '\\u003c');
}

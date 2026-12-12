import test from 'node:test';
import assert from 'node:assert/strict';
import { articleLinks, articleBlocks, articleLead } from '../src/journal-format.js';
import { entryMetadata, productData, siteUrl, sitemapEntries, jsonLd, articleData } from '../src/seo.js';

const article = {
  id: 'help',
  title: 'چاپ روی لباس',
  image: '/assets/hero.webp',
  text: 'انتخاب [هودی](/product-category/hoodies/) مناسب.\n\n## راهنما\n- طرح\n- اندازه\n\nچاپ',
};
const product = {
  id: 'hoodie',
  type: 'ready',
  name: 'گربه',
  image: '/assets/coffee-cat.webp',
  price: 450000,
  category: 'hoodies',
  variants: [
    { colorId: 'red', size: 'M', available: 0, price: 500000 },
    { colorId: 'blue', size: 'S', available: 3, price: 430000, sku: 'BLUE-S' },
    { colorId: 'blue', size: 'M', available: 2, price: 440000, sku: 'BLUE-M' },
  ],
};

test('editorial markup keeps paragraphs, lists and safe internal links', () => {
  const blocks = articleBlocks(article.text);
  assert.deepEqual(
    blocks.map((b) => b.type),
    ['paragraph', 'heading', 'list', 'paragraph'],
  );
  assert.deepEqual(blocks[2].items, ['طرح', 'اندازه']);
  assert.equal(articleLead(article.text), 'انتخاب هودی مناسب.');
  assert.equal(articleLinks(blocks[0].text)[1].href, '/product-category/hoodies/');
  for (const href of ['//example.com/', 'javascript:alert(1)', 'https://example.com/', '/a/../b/']) {
    assert.equal(articleLinks('[label](' + href + ')').length, 1);
  }
  assert.equal(articleBlocks('الف\r\nب')[0].text, 'الف\nب');
});

test('article metadata and JSON-LD share the configured origin and escape HTML', () => {
  const env = process.env.LISHA_PUBLIC_URL;
  process.env.LISHA_PUBLIC_URL = 'https://store.example/';
  try {
    const entry = { ...article, seoDescription: 'توضیح دستی', title: '</script><img src=x>' };
    const meta = entryMetadata('article', entry);
    assert.equal(meta.alternates.canonical, 'https://store.example/journal/help/');
    assert.equal(meta.openGraph.url, meta.alternates.canonical);
    assert.equal(meta.twitter.images[0].url, 'https://store.example/assets/hero.webp');
    assert.equal(meta.description, 'توضیح دستی');
    const text = jsonLd(articleData(entry));
    assert.ok(!text.includes('<'));
    assert.equal(JSON.parse(text)['@graph'][0].headline, entry.title);
  } finally {
    if (env === undefined) delete process.env.LISHA_PUBLIC_URL;
    else process.env.LISHA_PUBLIC_URL = env;
  }
});

test('product offer uses displayed default variant in rials, never fabricates reviews or stock', () => {
  const [detail] = productData(product);
  assert.equal(detail.offers.priceCurrency, 'IRR');
  assert.equal(detail.offers.price, 4300000);
  assert.equal(detail.offers.availability, 'https://schema.org/InStock');
  assert.equal(detail.sku, 'BLUE-S');
  assert.equal(detail.aggregateRating, undefined);
  const [sold] = productData({ ...product, variants: [] }, null, { total: 3, average: 4.3 });
  assert.equal(sold.offers.availability, 'https://schema.org/OutOfStock');
  assert.equal(sold.offers.price, 4500000);
  assert.equal(sold.aggregateRating.reviewCount, 3);
});

test('sitemap contains only public content and excludes blank garments and empty listings', () => {
  const entries = sitemapEntries({
    articles: [article],
    products: [product, { type: 'custom', id: 'blank-hoodies' }],
    categories: [
      { id: 'hoodies' },
      { id: 'empty' },
      { id: 'mugs', name: 'ماگ‌ها', guide: 'راهنمای خرید ماگ' },
    ],
  });
  const urls = entries.map((e) => e.url);
  for (const path of [
    '/shop/',
    '/journal/help/',
    '/product/hoodie/',
    '/product-category/hoodies/',
    '/product-category/mugs/',
  ]) {
    assert.ok(urls.includes(siteUrl(path)));
  }
  assert.ok(
    !urls.some((url) =>
      /empty|blank-hoodies|admin|checkout|wishlist|my-account|reviews|payment-result/.test(url),
    ),
  );
  assert.equal(new Set(urls).size, urls.length);
});

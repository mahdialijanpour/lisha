import { siteUrl } from '../seo';

export const dynamic = 'force-dynamic';

export default function robots() {
  return {
    rules: { userAgent: '*', allow: ['/', '/api/catalog/media/'], disallow: '/api/' },
    sitemap: siteUrl('/sitemap.xml'),
  };
}

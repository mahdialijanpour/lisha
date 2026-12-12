import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { media } from './db/schema.js'
import { productImage, problem } from './commerce-store.mjs'
import { emptyStorefront, heroStyles, storefrontTargets } from '../shared/storefront.js'
import { printingEnabled } from '../shared/print-spec.js'

const text = max => z.string().trim().max(max)
const required = max => text(max).min(1)
export const storefrontInput = z.object({
  version: z.number().int().nonnegative(),
  announcement: text(160),
  logo: text(200),
  aboutImage: text(200),
  about: text(12000),
  storyTitle: text(100),
  shopIntro: text(240),
  contact: text(3000),
  terms: text(25000),
  footer: text(220),
  seoTitle: text(100),
  seoDescription: text(200),
  homeTitle: required(100).default(emptyStorefront.homeTitle),
  heroStyle: z.enum(Object.keys(heroStyles)).default(emptyStorefront.heroStyle),
  heroEyebrow: text(60).default(emptyStorefront.heroEyebrow),
  categoriesTitle: required(100).default(emptyStorefront.categoriesTitle),
  productsTitle: required(100).default(emptyStorefront.productsTitle),
  journalTitle: required(100).default(emptyStorefront.journalTitle),
  journalIntro: text(400).default(emptyStorefront.journalIntro),
  homeJournalTitle: required(100).default(emptyStorefront.homeJournalTitle),
  homeFaqTitle: required(100).default(emptyStorefront.homeFaqTitle),
  homeReviewsTitle: required(100).default(emptyStorefront.homeReviewsTitle),
  slides: z.array(z.object({
    image: required(200), title: required(70), description: text(250),
    href: required(150).regex(/^\/(?:shop|custom-print|journal|about|contact|faq|terms-and-condition|(?:product-category|product|journal)\/[a-zA-Z0-9_-]+)\/$/),
    label: text(50)
  })).max(12),
  links: z.array(z.object({
    title: required(60), href: required(500).url().regex(/^https:\/\//i),
  })).max(16),
  faqs: z.array(z.object({ question: required(240), answer: required(3000) })).max(60),
})

export async function readStorefront(store) {
  return {...emptyStorefront, ...await store.setting('storefront')}
}

export function publicCatalog(catalog) {
  const {storefront,products,pricing} = catalog
  const allowed = new Set(storefrontTargets({...catalog, printingEnabled: printingEnabled(products, pricing)}).map(([url]) => url))
  return {...catalog, storefront: {...storefront, slides: storefront.slides.filter(slide => allowed.has(slide.href))}}
}

export async function saveStorefront(store, actor, input) {
  return store.transaction(async () => {
    const current = await readStorefront(store)
    if(input.version !== current.version) problem('ویترین تغییر کرده. صفحه را تازه کن و دوباره وارد ویرایش شو.',409)
    const verify = async src => {
      if (!src) return ''
      const path = productImage(src)
      if(path.startsWith('/api/')) {
        const [file] = await store.db.select({id:media.id}).from(media).where(eq(media.id,path.split('/').at(-1)))
        if(!file) problem('تصویر پیدا نشد. دوباره بارگذاری کن.')
      }
      return path
    }
    const result = {...input, version: current.version + 1, logo: await verify(input.logo), aboutImage: await verify(input.aboutImage), slides: []}
    for(const slide of input.slides) result.slides.push({...slide, image: await verify(slide.image)})
    await store.setSetting('storefront', result)
    await store.audit(actor,'storefront.update','storefront',{version:result.version})
    return result
  })
}

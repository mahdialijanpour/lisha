export const heroStyles = {
  classic: 'چیدمان ساده',
  framed: 'قاب ویترین',
}

// Empty content is intentional. Only the admin can publish copy or media.
export const emptyStorefront = {
  version: 0,
  announcement: '',
  logo: '',
  aboutImage: '',
  about: '',
  storyTitle: '',
  shopIntro: '',
  contact: '',
  terms: '',
  footer: '',
  seoTitle: '',
  seoDescription: '',
  homeTitle: 'فروشگاه لیشا',
  heroStyle: 'classic',
  heroEyebrow: '',
  categoriesTitle: 'دلخوشیِ تو کدومه؟',
  productsTitle: 'اینا دلِ ما رو بردن!',
  journalTitle: 'دفترچهٔ لیشا',
  journalIntro: '',
  homeJournalTitle: 'دفترچه‌ی کوچولوی لیشا',
  homeFaqTitle: 'سؤال تو، جوابِ ما.',
  homeReviewsTitle: 'قصهٔ دلخوشی‌های رسیده',
  slides: [],
  links: [],
  faqs: [],
}

export function storefrontTargets({categories, articles, products, printingEnabled, storefront}) {
  const links = [['/shop/', 'فروشگاه']]
  if (printingEnabled) links.push(['/custom-print/', 'چاپ دلخواه'])
  if (articles.length) links.push(['/journal/', 'دفترچه'])
  if (storefront.about.trim()) links.push(['/about/', 'دربارهٔ ما'])
  if (storefront.contact.trim() || storefront.links.length) links.push(['/contact/', 'ارتباط با ما'])
  if (storefront.faqs.length) links.push(['/faq/', 'سؤال‌های پرتکرار'])
  if (storefront.terms.trim()) links.push(['/terms-and-condition/', 'قوانین'])
  return [
    ...links,
    ...categories.map(c => ['/product-category/' + c.id + '/', 'دسته · ' + c.name]),
    ...products.filter(p=>p.type === 'ready').map(p => ['/product/' + p.id + '/', 'محصول · ' + p.name]),
    ...articles.map(a => ['/journal/' + a.id + '/', 'نوشته · ' + a.title]),
  ]
}

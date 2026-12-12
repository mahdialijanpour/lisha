import { articleLead } from './journal-format.js';

export function summary(text) {
  const plain = (text || '').replace(/\s+/g, ' ').trim();
  if (plain.length <= 165) return plain;
  const short = plain.slice(0, 164);
  return (short.lastIndexOf(' ') > 100 ? short.slice(0, short.lastIndexOf(' ')) : short) + '…';
}

export function collectionCopy(category) {
  return {
    title: category.name ? 'خرید ' + category.name : '',
    description: category.subtitle?.trim() || '',
  };
}

export function searchCopy(kind, entry, { empty = false } = {}) {
  let title, description;
  if (kind === 'article') {
    title = entry.title;
    description = articleLead(entry.text || '');
  } else if (kind === 'product') {
    title = entry.name ? 'خرید ' + entry.name : '';
    description = entry.description || entry.subtitle || entry.name;
  } else {
    const copy = collectionCopy(entry);
    title = empty ? entry.name : copy.title;
    description = copy.description || entry.guide || entry.name;
  }
  return {
    title: entry.seoTitle?.trim() || title,
    description: entry.seoDescription?.trim() || summary(description),
  };
}

import Link from 'next/link';
import { ArrowLeft, ChevronLeft, Clock3, List } from 'lucide-react';
import { fa } from './data';
import { articleBlocks, articleLinks } from './journal-format';
import { publicEntries } from './seo';
import './article.css';

export function Article({ article, catalog, reviewCount }) {
  // Avoid linking readers to deleted products, private pages or unpublished guides.
  const paths = new Set(publicEntries(catalog, reviewCount).map(({ path }) => path));
  const inline = (text) =>
    articleLinks(text).map((part, i) => {
      if (typeof part === 'string') return part;
      return paths.has(part.href) ? (
        <Link key={i} href={part.href}>
          {part.label}
        </Link>
      ) : (
        part.label
      );
    });
  const blocks = articleBlocks(article.text);
  const headings = blocks.filter((b) => b.type === 'heading');
  const lead = blocks[0]?.type === 'paragraph' && blocks[0].text.length <= 280 ? blocks.shift() : null;
  const minutes = Math.max(1, Math.ceil(article.text.split(/\s+/).length / 200));
  const published = article.createdAt > 1e12 ? new Date(article.createdAt) : null;
  return (
    <article className="wrap journal-entry">
      <nav className="page-head-crumbs" aria-label="مسیر صفحه">
        <Link href="/">خانه</Link>
        <ChevronLeft size={12} />
        <Link href="/journal/">دفترچهٔ لیشا</Link>
        <ChevronLeft size={12} />
        <span>{article.title}</span>
      </nav>
      <header className="journal-intro">
        <div>
          <div className="journal-byline">
            {article.tag && <span>{article.tag}</span>}
            <Link href={paths.has('/about/') ? '/about/' : '/'}>لیشا</Link>
            {published && (
              <time dateTime={published.toISOString()}>
                {published.toLocaleDateString('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'long' })}
              </time>
            )}
            <span>
              <Clock3 size={15} />
              {fa(minutes)} دقیقه مطالعه
            </span>
          </div>
          <h1>{article.title}</h1>
          {lead && <p>{inline(lead.text)}</p>}
        </div>
        {article.image && (
          <img className="article-cover" src={article.image} alt={article.title} fetchPriority="high" />
        )}
      </header>
      <div className={'journal-layout' + (headings.length > 1 ? ' with-outline' : '')}>
        {headings.length > 1 && (
          <nav aria-label="فهرست مقاله" className="journal-outline">
            <h2>
              <List size={18} />
              در این نوشته
            </h2>
            <ol>
              {headings.map((h) => (
                <li key={h.id}>
                  <a href={'#' + h.id}>{h.text}</a>
                </li>
              ))}
            </ol>
          </nav>
        )}
        <div className="journal-body">
          {blocks.map((block, i) => {
            if (block.type === 'heading')
              return (
                <h2 key={block.id} id={block.id}>
                  {block.text}
                </h2>
              );
            if (block.type === 'list')
              return (
                <ul key={i}>
                  {block.items.map((item, j) => (
                    <li key={j}>{inline(item)}</li>
                  ))}
                </ul>
              );
            return <p key={i}>{inline(block.text)}</p>;
          })}
          <Link className="text-link" href="/journal/">
            بقیهٔ نوشته‌های لیشا <ArrowLeft size={18} />
          </Link>
        </div>
      </div>
    </article>
  );
}

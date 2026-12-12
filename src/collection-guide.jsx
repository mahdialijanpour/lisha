import Link from 'next/link';
import { ArrowLeft, BookOpen } from 'lucide-react';
import { useCatalog } from './commerce-context';

export function CollectionGuide({ category }) {
  const { articles } = useCatalog();
  const post = category.articleId && articles.find((a) => a.id === category.articleId && a.published !== false);
  const guide = category.guide?.trim();
  if (!guide && !post) return null;
  return (
    <aside className="collection-guide">
      {guide && (
        <>
          <h2>راهنمای {category.name}</h2>
          {guide.split(/\r?\n\s*\r?\n/).map((text, i) => (
            <p key={i} style={{ whiteSpace: 'pre-line' }}>{text}</p>
          ))}
        </>
      )}
      {post && (
        <Link className="text-link" href={'/journal/' + post.id + '/'}>
          <BookOpen size={18} />
          {post.title}
          <ArrowLeft size={17} />
        </Link>
      )}
    </aside>
  );
}

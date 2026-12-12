import Link from 'next/link';
import { ArrowLeft, ArrowRight, ArrowUpLeft } from 'lucide-react';
import { useState } from 'react';
import { assetUrl } from './commerce-context';
import { fa } from './data';

export function HomeHero({ slides, style, eyebrow }) {
  const [index, setIndex] = useState(0);
  const current = index % slides.length;
  const slide = slides[current];
  const framed = style === 'framed';

  function step(offset) {
    setIndex((current + slides.length + offset) % slides.length);
  }

  return (
    <section className={framed ? 'wrap hero-framed' : 'hero wrap live-hero'} aria-label="ویترین لیشا">
      <div className={framed ? 'hero-framed-copy' : 'hero-copy'} aria-live="polite">
        {eyebrow && <span className="hero-eyebrow">{eyebrow}</span>}
        <h1>{slide.title}</h1>
        {slide.description && <p>{slide.description}</p>}
        <Link className="button hero-cta" href={slide.href}>
          {slide.label || 'بیشتر ببین'}
          <ArrowUpLeft size={18} />
        </Link>
      </div>
      <div className={framed ? 'hero-framed-visual' : 'hero-visual'}>
        <div className={framed ? 'hero-framed-image' : 'hero-photo'}>
          <img
            key={slide.image}
            src={assetUrl(slide.image)}
            alt={slide.title}
            fetchPriority={current === 0 ? 'high' : 'auto'}
          />
        </div>
        {slides.length > 1 && (
          <div className="hero-slide-nav" role="group" aria-label="اسلایدهای ویترین">
            <button type="button" aria-label="اسلاید قبلی" onClick={() => step(-1)}>
              <ArrowRight size={17} />
            </button>
            <div className="hero-slide-dots">
              {slides.map(({ title }, position) => (
                <button
                  key={position}
                  type="button"
                  aria-label={`اسلاید ${fa(position + 1)}، ${title}`}
                  aria-pressed={current === position}
                  onClick={() => setIndex(position)}
                >
                  <span />
                </button>
              ))}
            </div>
            <button type="button" aria-label="اسلاید بعدی" onClick={() => step(1)}>
              <ArrowLeft size={17} />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

import type { CollectionSummary } from '@bb/shared';
import Link from 'next/link';
import { Placeholder, type PlaceholderTone } from '@/components/brand/Placeholder';
import { cn } from '@/lib/cn';
import { pieces } from '@/lib/format';
import { SectionHeading } from './SectionHeading';

interface Tile {
  slug: string;
  tone: PlaceholderTone;
  className: string;
  /** Rendered title: plain words + optional script word. */
  title: { plain: string; script?: string };
  dark?: boolean;
  big?: boolean;
}

/** The four aesthetics on the canvas, in bento order. Each links to its collection. */
const TILES: Tile[] = [
  {
    slug: 'coquette-edit',
    tone: 'blush',
    big: true,
    title: { plain: 'coquette' },
    className:
      'col-span-2 h-[300px] rounded-[150px_150px_16px_16px] lg:col-span-1 lg:row-span-2 lg:h-auto lg:rounded-[260px_260px_16px_16px]',
  },
  {
    slug: 'clean-girl',
    tone: 't4',
    title: { plain: 'clean girl' },
    className: 'h-[220px] rounded-[16px] lg:h-auto',
  },
  {
    slug: 'old-money',
    tone: 'dark',
    dark: true,
    title: { plain: 'old money' },
    className: 'h-[220px] rounded-[16px] lg:h-auto',
  },
  {
    slug: 'desi-glam',
    tone: 't3',
    title: { plain: 'desi', script: 'glam' },
    className: 'col-span-2 h-[220px] rounded-[16px] lg:h-auto',
  },
];

/** "pick your era": an editorial bento of four collections. */
export function CuratedAesthetics({ collections }: { collections: readonly CollectionSummary[] }) {
  const bySlug = new Map(collections.map((c) => [c.slug, c]));
  const tiles = TILES.flatMap((t) => {
    const c = bySlug.get(t.slug);
    return c ? [{ ...t, collection: c }] : [];
  });
  if (tiles.length === 0) return null;
  return (
    <section aria-labelledby="era-title" className="reveal page-x pt-10 lg:pt-24">
      <SectionHeading
        id="era-title"
        eyebrow="curated aesthetics"
        before="pick your"
        script="era"
        aside={
          <p className="muted m-0 hidden max-w-[340px] text-[15px] leading-[1.6] lg:block">
            Four moods, styled head to toe. Shop the whole vibe or one piece at a time.
          </p>
        }
      />
      <ul className="m-0 mt-5 grid list-none grid-cols-2 gap-3 p-0 lg:mt-8 lg:grid-cols-[1.2fr_1fr_1fr] lg:grid-rows-[300px_300px] lg:gap-4">
        {tiles.map((t) => (
          <li key={t.slug} className={cn('relative overflow-hidden', t.className)}>
            <Link
              href={`/collections/${t.slug}`}
              className={cn('absolute inset-0 block', !t.dark && 'on-tint')}
            >
              <Placeholder
                tone={t.tone}
                className="absolute inset-0"
                style={t.dark ? { background: 'var(--color-deeprose-band)' } : undefined}
              />
              <span
                className={cn(
                  'absolute bottom-[22px] left-6 block lg:left-8',
                  t.dark ? 'text-paper' : 'text-ink',
                )}
              >
                <span
                  className={cn(
                    'block text-[12px] tracking-[0.24em]',
                    // rose-700: plain rose is 4.4:1 on the darker tile tints (AA needs 4.5).
                    t.dark ? 'text-paper' : 'eyebrow text-rose-700',
                  )}
                >
                  {pieces(t.collection.productCount)}
                </span>
                <span
                  className={cn(
                    'block font-light tracking-[0.05em]',
                    t.big ? 'text-[40px] lg:text-[52px]' : 'text-[28px] lg:text-[36px]',
                  )}
                >
                  {t.title.plain}
                  {t.title.script ? (
                    <>
                      {' '}
                      <span className="script text-[38px] lg:text-[58px]">{t.title.script}</span>
                    </>
                  ) : null}
                </span>
                {t.big || t.title.script ? (
                  <span className="mt-1 block text-[14px]">{t.collection.story} →</span>
                ) : null}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

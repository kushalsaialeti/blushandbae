import type { CollectionSummary, SectionProps } from '@bb/shared';
import Image from '@/components/ui/Image';
import Link from 'next/link';
import { Placeholder } from '@/components/brand/Placeholder';
import { cn } from '@/lib/cn';
import { pieces } from '@/lib/format';
import { SectionHeading } from './SectionHeading';

/** Bento shapes by position: the first tile is the tall arch, the last spans the row on phones. */
const SHAPES = [
  'col-span-2 h-[300px] rounded-[150px_150px_16px_16px] lg:col-span-1 lg:row-span-2 lg:h-auto lg:rounded-[260px_260px_16px_16px]',
  'h-[220px] rounded-[16px] lg:h-auto',
  'h-[220px] rounded-[16px] lg:h-auto',
  'col-span-2 h-[220px] rounded-[16px] lg:h-auto',
];

/** "pick your era": an editorial bento of up to four collections, chosen in the admin. */
export function CuratedAesthetics({
  content,
  collections,
}: {
  content: SectionProps<'aesthetics'>;
  collections: readonly CollectionSummary[];
}) {
  const bySlug = new Map(collections.map((c) => [c.slug, c]));
  const tiles = content.tiles.flatMap((t) => {
    const c = bySlug.get(t.collectionSlug);
    return c ? [{ ...t, collection: c }] : [];
  });
  if (tiles.length === 0) return null;
  return (
    <section aria-labelledby="era-title" className="reveal page-x pt-10 lg:pt-24">
      <SectionHeading
        id="era-title"
        eyebrow={content.eyebrow}
        before={content.heading.before}
        script={content.heading.script}
        after={content.heading.after}
        aside={
          content.intro ? (
            <p className="muted m-0 hidden max-w-[340px] text-[15px] leading-[1.6] lg:block">
              {content.intro}
            </p>
          ) : null
        }
      />
      <ul className="m-0 mt-5 grid list-none grid-cols-2 gap-3 p-0 lg:mt-8 lg:grid-cols-[1.2fr_1fr_1fr] lg:grid-rows-[300px_300px] lg:gap-4">
        {tiles.map((t, i) => {
          const big = i === 0;
          // Photos and the dark tile carry paper text; light tints carry ink.
          const light = !t.image && t.tone !== 'dark';
          return (
            <li key={t.collectionSlug} className={cn('relative overflow-hidden', SHAPES[i])}>
              <Link
                href={`/collections/${t.collectionSlug}`}
                className={cn('absolute inset-0 block', light && 'on-tint')}
              >
                {t.image ? (
                  <>
                    <Image
                      src={t.image}
                      alt=""
                      fill
                      sizes="(min-width: 1024px) 33vw, 50vw"
                      className="object-cover"
                    />
                    <span
                      aria-hidden
                      className="absolute inset-0 bg-[linear-gradient(to_top,rgba(74,46,36,0.72),rgba(74,46,36,0)_60%)]"
                    />
                  </>
                ) : (
                  <Placeholder
                    tone={t.tone}
                    className="absolute inset-0"
                    style={
                      t.tone === 'dark' ? { background: 'var(--color-deeprose-band)' } : undefined
                    }
                  />
                )}
                <span
                  className={cn(
                    'absolute bottom-[22px] left-6 block lg:left-8',
                    light ? 'text-ink' : 'text-paper',
                  )}
                >
                  <span
                    className={cn(
                      'block text-[12px] tracking-[0.24em]',
                      // rose-700: plain rose is 4.4:1 on the darker tile tints (AA needs 4.5).
                      light ? 'eyebrow text-rose-700' : 'text-paper',
                    )}
                  >
                    {pieces(t.collection.productCount)}
                  </span>
                  <span
                    className={cn(
                      'block font-light tracking-[0.05em]',
                      big ? 'text-[40px] lg:text-[52px]' : 'text-[28px] lg:text-[36px]',
                    )}
                  >
                    {t.plain}
                    {t.script ? (
                      <>
                        {' '}
                        <span
                          className={cn(
                            'script text-[38px] lg:text-[58px]',
                            !light && 'text-paper',
                          )}
                        >
                          {t.script}
                        </span>
                      </>
                    ) : null}
                  </span>
                  {(big || t.script) && t.collection.story ? (
                    <span className="mt-1 block text-[14px]">{t.collection.story} →</span>
                  ) : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

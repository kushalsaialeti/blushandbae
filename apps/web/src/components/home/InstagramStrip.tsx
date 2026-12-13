import type { SectionProps, StoreContent } from '@bb/shared';
import Image from '@/components/ui/Image';
import { Placeholder, type PlaceholderTone } from '@/components/brand/Placeholder';
import { SectionHeading } from './SectionHeading';

const SHAPES: { h: string; r: string; tone: PlaceholderTone }[] = [
  {
    h: 'h-[200px] lg:h-[280px]',
    r: 'rounded-[100px_100px_12px_12px] lg:rounded-[140px_140px_16px_16px]',
    tone: 'blush',
  },
  { h: 'h-[200px] lg:h-[220px]', r: 'rounded-[12px] lg:rounded-[16px]', tone: 't3' },
  { h: 'h-[150px] lg:h-[300px]', r: 'rounded-[12px] lg:rounded-[16px]', tone: 't4' },
  { h: 'h-[150px] lg:h-[220px]', r: 'rounded-[12px] lg:rounded-[16px]', tone: 't2' },
  { h: 'hidden lg:block lg:h-[280px]', r: 'lg:rounded-[16px]', tone: 't3' },
  { h: 'hidden lg:block lg:h-[200px]', r: 'lg:rounded-[100px_100px_16px_16px]', tone: 'blush' },
];

/**
 * "worn & loved": the Instagram grid. Tiles show the owner's post images once added in the
 * admin; until then soft placeholders link to the real profile. The star rating and review
 * quote from the canvas appear only when real reviews exist (Phase 6), never invented.
 */
export function InstagramStrip({
  content,
  store,
}: {
  content: SectionProps<'instagram'>;
  store: StoreContent;
}) {
  const ig = { handle: store.instagramHandle, url: store.instagramUrl };
  return (
    <section
      aria-labelledby="ig-title"
      className="reveal page-x grid grid-cols-[minmax(0,1fr)] gap-4 pt-10 lg:grid-cols-[4fr_8fr] lg:gap-12 lg:pt-24"
    >
      <div>
        <SectionHeading
          id="ig-title"
          eyebrow={content.eyebrow}
          before={content.heading.before}
          script={content.heading.script}
          after={content.heading.after}
        />
        <p className="muted mt-3 mb-0 text-[13px] lg:mt-6">
          tag{' '}
          <a
            href={ig.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-rose underline"
          >
            {ig.handle}
            <span className="sr-only"> on Instagram (opens in a new tab)</span>
          </a>{' '}
          to be featured
        </p>
      </div>
      <ul className="m-0 grid list-none grid-cols-2 items-start gap-2.5 p-0 lg:grid-cols-3 lg:gap-4">
        {SHAPES.map((s, i) => {
          const src = content.images[i];
          return (
            <li key={i} className={s.h.includes('hidden') ? 'hidden lg:block' : undefined}>
              <a
                href={ig.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`See ${ig.handle} on Instagram (opens in a new tab)`}
                className={`relative block overflow-hidden ${s.h.replace('hidden lg:block ', '')} ${s.r}`}
              >
                {src ? (
                  <Image
                    src={src}
                    alt=""
                    fill
                    sizes="(min-width: 1024px) 22vw, 50vw"
                    className="object-cover"
                  />
                ) : (
                  <Placeholder tone={s.tone} className="absolute inset-0" />
                )}
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

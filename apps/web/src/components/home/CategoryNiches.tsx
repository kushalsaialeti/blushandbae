import type { CategorySummary, SectionProps } from '@bb/shared';
import Link from 'next/link';
import { Ornament } from '@/components/brand/Ornament';
import { Placeholder, type PlaceholderTone } from '@/components/brand/Placeholder';
import { NicheTile } from '@/components/product/NicheTile';
import { SectionHeading } from './SectionHeading';

const TONES: PlaceholderTone[] = ['blush', 't4', 't3', 't2', 'blush', 't4', 't3', 't2'];

/** Mobile-only "stories" row of arched thumbnails (HomeMobile.html). */
export function CategoryStories({ categories }: { categories: readonly CategorySummary[] }) {
  const items = [{ slug: '', name: 'new', href: '/shop?sort=newest' }].concat(
    categories.map((c) => ({ slug: c.slug, name: c.name, href: `/shop/${c.slug}` })),
  );
  return (
    <nav aria-label="Browse" className="pt-6 lg:hidden">
      <ul className="no-scrollbar m-0 flex list-none gap-3.5 overflow-x-auto px-5 py-0">
        {items.map((s, i) => (
          <li key={s.href} className="shrink-0">
            <Link href={s.href} className="flex flex-col items-center gap-1.5 text-[12px]">
              <span
                className={`block h-[84px] w-[70px] rounded-[35px_35px_12px_12px] p-[3px] ${
                  i < 2 ? 'border-2 border-heart' : 'border border-line'
                }`}
              >
                <Placeholder
                  tone={TONES[i % TONES.length]}
                  className="h-full w-full rounded-[32px_32px_9px_9px]"
                />
              </span>
              {s.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** "find your little thing": arched niche tiles with piece counts (7 desktop, 6 mobile). */
export function CategoryNiches({
  content,
  categories,
}: {
  content: SectionProps<'categories'>;
  categories: readonly CategorySummary[];
}) {
  if (categories.length === 0) return null;
  return (
    <section aria-labelledby="niches-title" className="reveal page-x pt-10 lg:pt-24">
      <SectionHeading
        id="niches-title"
        eyebrow={content.eyebrow}
        before={content.heading.before}
        script={content.heading.script}
        after={content.heading.after}
        align="center"
      />
      <Ornament className="mx-auto mt-3.5 hidden max-w-[420px] lg:flex" />
      <ul className="m-0 mt-[18px] grid list-none grid-cols-3 gap-3 p-0 lg:mt-10 lg:grid-cols-7 lg:gap-5">
        {categories.slice(0, 7).map((c, i) => (
          <li key={c.id} className={i === 6 ? 'hidden lg:block' : undefined}>
            <NicheTile
              href={`/shop/${c.slug}`}
              label={c.name}
              count={c.productCount}
              tone={TONES[i % TONES.length]}
              image={c.heroImage}
              compact={false}
              className="[&_.label]:text-[13px] [&_.label]:lg:text-[16px] [&_.sub]:hidden [&_.sub]:lg:block"
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

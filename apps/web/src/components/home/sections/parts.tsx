import type { ContentHeading, ProductSummary, SectionBackground } from '@bb/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { StoreProductCard } from '@/components/product/StoreProductCard';
import { cn } from '@/lib/cn';
import { SectionHeading } from '../SectionHeading';

/** Background classes for a section band (approved colours only). */
export const BAND_CLASS: Readonly<Record<SectionBackground, string>> = {
  paper: 'bg-paper',
  blush: 'bg-blush',
  petal: 'bg-petal',
  deep: 'band-deep',
};

/** The heading's words in reading order: "before script after". */
export function HeadingWords({ heading }: { heading: ContentHeading }) {
  return (
    <>
      {heading.before ? `${heading.before} ` : null}
      <span className="script text-[42px] lg:text-[64px]">{heading.script}</span>
      {heading.after ? ` ${heading.after}` : null}
    </>
  );
}

/** A section's eyebrow and h2 (a separate phone heading when one is set). */
export function SectionTitle({
  id,
  eyebrow,
  heading,
  mobileHeading = null,
  align = 'left',
  aside,
}: {
  id: string;
  eyebrow: string;
  heading: ContentHeading;
  mobileHeading?: ContentHeading | null;
  align?: 'left' | 'center';
  aside?: ReactNode;
}) {
  if (!mobileHeading) {
    return (
      <SectionHeading
        id={id}
        eyebrow={eyebrow || undefined}
        before={heading.before}
        script={heading.script}
        after={heading.after}
        align={align}
        aside={aside}
      />
    );
  }
  return (
    <div className={cn(align === 'center' && 'text-center')}>
      {eyebrow ? <div className="eyebrow text-[11px] lg:text-[12px]">{eyebrow}</div> : null}
      <h2 id={id} className="h2">
        <span className="md:hidden">
          <HeadingWords heading={mobileHeading} />
        </span>
        <span className="max-md:hidden">
          <HeadingWords heading={heading} />
        </span>
      </h2>
    </div>
  );
}

/** Products in a 2 / 3 / 4-up grid (the shop's grid sizes). */
export function ProductGridView({
  id,
  eyebrow,
  heading,
  products,
  viewAll,
}: {
  id: string;
  eyebrow: string;
  heading: ContentHeading;
  products: readonly ProductSummary[];
  viewAll: { label: string; href: string } | null;
}) {
  if (products.length === 0) return null;
  return (
    <section aria-labelledby={id} className="reveal page-x pt-10 lg:pt-24">
      <SectionTitle
        id={id}
        eyebrow={eyebrow}
        heading={heading}
        aside={
          viewAll ? (
            <Link href={viewAll.href} className="tap-44 text-[13px] underline lg:text-[14px]">
              {viewAll.label}
            </Link>
          ) : undefined
        }
      />
      <ul className="m-0 mt-4 grid list-none grid-cols-2 gap-3 p-0 md:grid-cols-3 lg:mt-8 lg:grid-cols-4 lg:gap-6">
        {products.map((p) => (
          <li key={p.id}>
            <StoreProductCard
              product={p}
              sizes="(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw"
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Extra space above a section. */
export const SPACE_ABOVE = {
  none: '',
  sm: 'pt-4 lg:pt-6',
  md: 'pt-8 lg:pt-12',
  lg: 'pt-14 lg:pt-20',
} as const;

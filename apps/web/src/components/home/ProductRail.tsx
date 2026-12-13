'use client';

import type { ProductSummary } from '@bb/shared';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useRef } from 'react';
import { StoreProductCard } from '@/components/product/StoreProductCard';
import { SectionHeading } from './SectionHeading';

export interface ProductRailProps {
  id: string;
  eyebrow: string;
  before?: string;
  script: string;
  after?: string;
  products: readonly ProductSummary[];
  /** null = no "view all" link. */
  viewAllHref: string | null;
  viewAllLabel?: string;
}

/**
 * A 4-up rail with prev / next arrows on desktop and swipe (scroll snap) on mobile
 * ("new arrivals").
 */
export function ProductRail({
  id,
  eyebrow,
  before,
  script,
  after,
  products,
  viewAllHref,
  viewAllLabel = 'view all',
}: ProductRailProps) {
  const track = useRef<HTMLUListElement>(null);
  const scroll = (dir: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.75, behavior: 'smooth' });
  };
  if (products.length === 0) return null;
  return (
    <section aria-labelledby={id} className="reveal pt-10 lg:pt-24">
      <div className="page-x">
        <SectionHeading
          id={id}
          eyebrow={eyebrow}
          before={before}
          script={script}
          after={after}
          aside={
            <>
              {viewAllHref ? (
                <Link href={viewAllHref} className="tap-44 text-[13px] underline lg:hidden">
                  {viewAllLabel}
                </Link>
              ) : null}
              <div className="hidden gap-2 lg:flex">
                <button
                  type="button"
                  className="btn btn-line btn-icon w-12"
                  aria-label="Previous products"
                  aria-controls={`${id}-track`}
                  onClick={() => {
                    scroll(-1);
                  }}
                >
                  <ArrowLeft aria-hidden size={18} strokeWidth={1.6} />
                </button>
                <button
                  type="button"
                  className="btn btn-line btn-icon w-12"
                  aria-label="Next products"
                  aria-controls={`${id}-track`}
                  onClick={() => {
                    scroll(1);
                  }}
                >
                  <ArrowRight aria-hidden size={18} strokeWidth={1.6} />
                </button>
              </div>
            </>
          }
        />
      </div>
      <ul
        id={`${id}-track`}
        ref={track}
        className="no-scrollbar m-0 mt-1 pt-3 flex snap-x snap-mandatory list-none gap-3 overflow-x-auto scroll-smooth px-5 pb-4 lg:mt-3 lg:pt-5 lg:gap-6 lg:px-[max(48px,calc((100vw-1440px)/2+48px))]"
      >
        {products.map((p, i) => (
          <li
            key={p.id}
            className="w-[158px] shrink-0 snap-start lg:w-[calc((min(100vw,1440px)-96px-72px)/4)]"
          >
            <StoreProductCard
              product={p}
              priority={i < 2}
              sizes="(min-width: 1024px) 25vw, 158px"
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

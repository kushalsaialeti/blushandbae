'use client';

import type { ProductSummary } from '@bb/shared';
import { LayoutGrid, Rows3 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { StoreProductCard } from '@/components/product/StoreProductCard';
import { buttonClass } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { cn } from '@/lib/cn';
import { SORT_OPTIONS, shopHref, withFilters, type ShopFilters, type StylingTip } from '@/lib/shop';

export interface ShopResultsProps {
  basePath: string;
  filters: ShopFilters;
  items: ProductSummary[];
  total: number;
  tip?: StylingTip | null;
  keep?: Record<string, string>;
  /** Whether filters are active (changes the empty-state action). */
  filtered: boolean;
  emptyHint?: string;
}

/**
 * Results bar ("showing n of m", sort, 3-up / 4-up density), the product grid with an editorial
 * styling tip after the fourth card, the empty state, and "load more" with progress.
 */
export function ShopResults({
  basePath,
  filters,
  items,
  total,
  tip,
  keep = {},
  filtered,
  emptyHint,
}: ShopResultsProps) {
  const router = useRouter();
  const [cols, setCols] = useState<3 | 4>(3);
  const shown = items.length;
  const seen = total ? Math.round((shown / total) * 100) : 0;
  const cleared = withFilters(filters, { styles: [], tone: null, max: null, inStock: false });

  return (
    <div>
      <div className="hidden items-center justify-between border-b border-line pb-4 lg:flex">
        <span className="muted text-[14px]" aria-live="polite">
          showing {shown} of {total} {total === 1 ? 'result' : 'results'}
        </span>
        <div className="flex items-center gap-3">
          <Select
            label="Sort products"
            hideLabel
            prefix="sort:"
            value={filters.sort}
            options={SORT_OPTIONS}
            onValueChange={(sort) => {
              router.push(shopHref(basePath, withFilters(filters, { sort }), keep), {
                scroll: false,
              });
            }}
          />
          <div className="flex gap-1" role="group" aria-label="Grid density">
            <button
              type="button"
              className={cn('chip w-[42px] px-0', cols === 3 && 'on')}
              aria-pressed={cols === 3}
              aria-label="3 per row"
              onClick={() => {
                setCols(3);
              }}
            >
              <Rows3 aria-hidden size={16} strokeWidth={1.6} />
            </button>
            <button
              type="button"
              className={cn('chip w-[42px] px-0', cols === 4 && 'on')}
              aria-pressed={cols === 4}
              aria-label="4 per row"
              onClick={() => {
                setCols(4);
              }}
            >
              <LayoutGrid aria-hidden size={16} strokeWidth={1.6} />
            </button>
          </div>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="py-20 text-center">
          <p className="m-0 text-[36px] font-light tracking-[0.05em] text-cocoa">
            nothing here <span className="script text-[46px]">yet</span>
          </p>
          <p className="muted">{emptyHint ?? 'Try removing a filter.'}</p>
          {filtered ? (
            <Link
              href={shopHref(basePath, cleared, keep)}
              scroll={false}
              className={buttonClass({ variant: 'line' })}
            >
              clear filters
            </Link>
          ) : (
            <Link href="/shop" className={buttonClass({ variant: 'line' })}>
              shop everything
            </Link>
          )}
        </div>
      ) : (
        <ul
          className={cn(
            'm-0 mt-[18px] grid list-none grid-cols-2 gap-x-3 gap-y-[26px] p-0 md:grid-cols-3 lg:mt-7 lg:gap-x-6 lg:gap-y-10',
            cols === 4 && 'lg:grid-cols-4',
          )}
        >
          {items.flatMap((p, i) => [
            ...(i === 4 && tip
              ? [
                  <li key="styling-tip" className="col-span-2 md:col-span-1">
                    <TipTile tip={tip} />
                  </li>,
                ]
              : []),
            <li key={p.id}>
              <StoreProductCard
                product={p}
                priority={i < 2}
                sizes={
                  cols === 4 ? '(min-width: 1024px) 18vw, 50vw' : '(min-width: 1024px) 25vw, 50vw'
                }
              />
            </li>,
          ])}
        </ul>
      )}

      {items.length > 0 ? (
        <div className="mt-12 text-center">
          <div className="muted text-[14px]">
            you’ve seen {shown} of {total}
          </div>
          <div
            className="mx-auto mt-3 mb-[18px] h-0.5 w-60 overflow-hidden rounded-[2px] bg-line"
            role="progressbar"
            aria-label="Products seen"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={seen}
          >
            <div
              className="bar-fill bg-ink"
              style={{ transform: `scaleX(${seen / 100})`, background: 'var(--color-ink)' }}
            />
          </div>
          {shown < total ? (
            <Link
              href={shopHref(basePath, { ...filters, page: filters.page + 1 }, keep)}
              scroll={false}
              className={buttonClass({ variant: 'line' })}
            >
              load more
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function TipTile({ tip }: { tip: StylingTip }) {
  return (
    <div className="rise flex h-full items-center gap-3.5 rounded-[22px] bg-deeprose-band p-5 text-paper md:flex-col md:items-start md:justify-end md:gap-3 md:rounded-[140px_140px_16px_16px] md:p-[30px]">
      <div className="flex-1 md:flex-none">
        <div className="text-[11px] tracking-[0.2em] md:text-[12px] md:tracking-[0.24em]">
          {tip.eyebrow}
        </div>
        <div className="mt-1 text-[22px] leading-[1.1] font-light tracking-[0.04em] md:text-[32px]">
          {tip.plain}{' '}
          <span className="script text-[30px] text-blush-ink md:text-[42px]">{tip.script}</span>
        </div>
        <div className="mt-1 hidden text-[14px] md:block">{tip.sub}</div>
      </div>
      <Link
        href={tip.href}
        className={buttonClass({ variant: 'light', size: 'sm', className: 'px-4 md:self-start' })}
      >
        {tip.cta}
      </Link>
    </div>
  );
}

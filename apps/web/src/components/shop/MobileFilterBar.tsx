'use client';

import { ArrowUpDown, Check, SlidersHorizontal } from 'lucide-react';
import Link from 'next/link';
import { useState, type MouseEvent, type ReactNode } from 'react';
import { Sheet } from '@/components/ui/Overlay';
import { SORT_OPTIONS, shopHref, withFilters, type ShopFilters } from '@/lib/shop';

export interface MobileFilterBarProps {
  basePath: string;
  filters: ShopFilters;
  activeCount: number;
  total: number;
  keep?: Record<string, string>;
  /** The server-rendered filter panel. */
  panel: ReactNode;
}

/** Mobile "filter · sort" pill (PLPMobile.html) opening bottom sheets; links apply instantly. */
export function MobileFilterBar({
  basePath,
  filters,
  activeCount,
  total,
  keep = {},
  panel,
}: MobileFilterBarProps) {
  const [sheet, setSheet] = useState<'filter' | 'sort' | null>(null);
  const closeOnLink = (e: MouseEvent) => {
    if (e.target instanceof Element && e.target.closest('a')) setSheet(null);
  };
  const sortLabel = SORT_OPTIONS.find((s) => s.value === filters.sort)?.label ?? 'sort';
  return (
    <>
      <div className="pointer-events-none sticky bottom-[calc(var(--tabbar-h)+18px)] z-[35] flex justify-center lg:hidden">
        <div className="pointer-events-auto flex overflow-hidden rounded-pill bg-ink shadow-[0_16px_34px_-14px_rgba(74,46,36,0.7)]">
          <button
            type="button"
            onClick={() => {
              setSheet('filter');
            }}
            className="flex h-[50px] items-center gap-2 border-0 bg-transparent px-6 text-[14px] tracking-[0.06em] text-paper"
          >
            <SlidersHorizontal aria-hidden size={16} strokeWidth={1.6} />
            filter
            {activeCount ? (
              <span
                className="rounded-pill bg-heart px-[7px] py-px text-[11px]"
                aria-label={`${activeCount} active`}
              >
                {activeCount}
              </span>
            ) : null}
          </button>
          <span aria-hidden className="my-3 w-px bg-paper/25" />
          <button
            type="button"
            onClick={() => {
              setSheet('sort');
            }}
            className="flex h-[50px] items-center gap-2 border-0 bg-transparent px-6 text-[14px] tracking-[0.06em] text-paper"
          >
            <ArrowUpDown aria-hidden size={16} strokeWidth={1.6} />
            {filters.sort === 'featured' ? 'sort' : sortLabel}
          </button>
        </div>
      </div>

      <Sheet
        open={sheet === 'filter'}
        onOpenChange={(o) => {
          setSheet(o ? 'filter' : null);
        }}
        title="filters"
        hideHeader
      >
        {/* Clicking any filter link applies it and closes the sheet. */}
        <div onClickCapture={closeOnLink}>{panel}</div>
        <button
          type="button"
          className="btn btn-dark mt-2 w-full"
          onClick={() => {
            setSheet(null);
          }}
        >
          show {total} {total === 1 ? 'piece' : 'pieces'}
        </button>
      </Sheet>

      <Sheet
        open={sheet === 'sort'}
        onOpenChange={(o) => {
          setSheet(o ? 'sort' : null);
        }}
        title="sort by"
      >
        <ul className="m-0 mt-2 list-none p-0" onClickCapture={closeOnLink}>
          {SORT_OPTIONS.map((s) => {
            const on = filters.sort === s.value;
            return (
              <li key={s.value}>
                <Link
                  href={shopHref(basePath, withFilters(filters, { sort: s.value }), keep)}
                  scroll={false}
                  aria-current={on ? 'true' : undefined}
                  className="flex min-h-11 items-center justify-between border-b border-line px-1 py-[15px] text-[15px]"
                >
                  {s.label}
                  {on ? (
                    <Check aria-hidden size={18} strokeWidth={1.8} className="text-rose" />
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </Sheet>
    </>
  );
}

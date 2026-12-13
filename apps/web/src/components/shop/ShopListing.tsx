import type { ProductListResponse, ProductSummary } from '@bb/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { HeartsBand } from '@/components/brand/HeartsBand';
import { cn } from '@/lib/cn';
import { pieces } from '@/lib/format';
import { apiGet } from '@/lib/server';
import {
  STYLE_TAGS,
  TONES,
  activeFilterCount,
  apiProductsQuery,
  shopHref,
  withFilters,
  type ShopFilters,
  type StylingTip,
} from '@/lib/shop';
import { FilterPanel } from './FilterPanel';
import { MobileFilterBar } from './MobileFilterBar';
import { ShopResults } from './ShopResults';

export interface ShopListingProps {
  basePath: string;
  filters: ShopFilters;
  scope: { category?: string; collection?: string; q?: string };
  breadcrumb: { label: string; href?: string }[];
  title: string;
  /** h2 when the page already has its own h1 (the collection hero); one h1 per page. */
  titleAs?: 'h1' | 'h2';
  intro?: string | undefined;
  /** Links under the title, e.g. a category's sub-categories. */
  subNav?: ReactNode;
  tip?: StylingTip | null | undefined;
  /** Category whose style tags to offer (all categories when omitted). */
  styleCategory?: string | undefined;
  keep?: Record<string, string>;
  /** Extra content when nothing matches (e.g. search suggestions). */
  whenEmpty?: ReactNode;
}

/** Loads pages 1..filters.page so "load more" keeps earlier items (server-rendered, shareable). */
async function loadPages(
  filters: ShopFilters,
  scope: ShopListingProps['scope'],
): Promise<{ items: ProductSummary[]; total: number; facets: Record<string, number> }> {
  const pages = await Promise.all(
    Array.from({ length: filters.page }, (_, i) =>
      apiGet<ProductListResponse>(`/catalog/products?${apiProductsQuery(filters, scope, i + 1)}`),
    ),
  );
  const seen = new Set<string>();
  const items = pages
    .flatMap((p) => p.items)
    .filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
  return { items, total: pages[0]?.total ?? 0, facets: pages[0]?.facets.tags ?? {} };
}

/**
 * Product listing (PLP.html / PLPMobile.html): hero with breadcrumb, count and quick style chips;
 * sticky filter sidebar on desktop; "filter · sort" sheets on mobile; results grid.
 */
export async function ShopListing({
  basePath,
  filters,
  scope,
  breadcrumb,
  title,
  titleAs: TitleTag = 'h1',
  intro,
  subNav,
  tip,
  styleCategory,
  keep = {},
  whenEmpty,
}: ShopListingProps) {
  const { items, total, facets } = await loadPages(filters, scope);

  const candidates = styleCategory
    ? (STYLE_TAGS[styleCategory] ?? [])
    : Object.entries(facets)
        .filter(([t]) => !TONES.some((tone) => tone.tag === t))
        .sort((a, b) => b[1] - a[1])
        .map(([t]) => t)
        .slice(0, 8);
  const styles = candidates
    .map((tag) => ({ tag, count: facets[tag] ?? 0 }))
    .filter((s) => s.count > 0 || filters.styles.includes(s.tag));
  const tones = TONES.map((t) => t.tag).filter((t) => (facets[t] ?? 0) > 0 || filters.tone === t);
  const activeCount = activeFilterCount(filters);

  const panel = (
    <FilterPanel basePath={basePath} filters={filters} styles={styles} tones={tones} keep={keep} />
  );

  return (
    <>
      <HeartsBand aria-labelledby="listing-title">
        <div className="page-x flex flex-col gap-4 pt-[18px] pb-5 lg:flex-row lg:items-end lg:justify-between lg:gap-8 lg:pt-[30px] lg:pb-[34px]">
          <div>
            <nav aria-label="Breadcrumb" className="muted text-[12px] lg:text-[13px]">
              <ol className="m-0 flex list-none flex-wrap gap-1 p-0">
                {breadcrumb.map((b, i) => (
                  <li key={b.label} className="flex gap-1">
                    {b.href ? (
                      <Link href={b.href} className="tap-44">
                        {b.label}
                      </Link>
                    ) : (
                      <span aria-current="page" className="font-medium text-ink">
                        {b.label}
                      </span>
                    )}
                    {i < breadcrumb.length - 1 ? <span aria-hidden>/</span> : null}
                  </li>
                ))}
              </ol>
            </nav>
            <TitleTag
              id="listing-title"
              className="mt-1.5 mb-0 text-[40px] leading-none font-light tracking-[0.05em] text-cocoa lowercase lg:mt-2.5 lg:text-[64px]"
            >
              {title}{' '}
              <span className="text-[14px] tracking-[0.04em] text-cocoa-700 lg:text-[18px]">
                {pieces(total)}
              </span>
            </TitleTag>
            {subNav}
            {intro ? (
              <p className="muted mt-3 mb-0 hidden max-w-[520px] text-[15px] leading-[1.6] lg:block">
                {intro}
              </p>
            ) : null}
          </div>
          {styles.length ? (
            <ul
              aria-label="Quick filters"
              className="no-scrollbar -mx-5 m-0 flex list-none gap-2 overflow-x-auto px-5 py-0 lg:mx-0 lg:max-w-[640px] lg:flex-wrap lg:justify-end lg:overflow-visible lg:px-0"
            >
              {[{ tag: 'all', count: total }, ...styles].map((s) => {
                const on =
                  s.tag === 'all'
                    ? filters.styles.length === 0
                    : filters.styles.length === 1 && filters.styles[0] === s.tag;
                const next = withFilters(filters, { styles: s.tag === 'all' ? [] : [s.tag] });
                return (
                  <li key={s.tag} className="shrink-0">
                    <Link
                      href={shopHref(basePath, next, keep)}
                      scroll={false}
                      aria-current={on ? 'true' : undefined}
                      className={cn(
                        'chip h-9 px-3.5 text-[13px] lg:h-[38px] lg:px-4 lg:text-[14px]',
                        on && 'on',
                      )}
                    >
                      {s.tag}
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      </HeartsBand>

      <div className="page-x flex items-start gap-12 pt-[18px] pb-[120px] lg:pt-[30px] lg:pb-24">
        <aside
          aria-label="Filters"
          className="sticky top-[100px] hidden w-[264px] shrink-0 lg:block"
        >
          {panel}
        </aside>
        <div className="min-w-0 flex-1">
          <ShopResults
            basePath={basePath}
            filters={filters}
            items={items}
            total={total}
            tip={activeCount === 0 ? tip : null}
            keep={keep}
            filtered={activeCount > 0}
          />
          {items.length === 0 ? whenEmpty : null}
          <MobileFilterBar
            basePath={basePath}
            filters={filters}
            activeCount={activeCount}
            total={total}
            keep={keep}
            panel={panel}
          />
        </div>
      </div>
    </>
  );
}

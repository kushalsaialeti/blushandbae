import type { CategorySummary } from '@bb/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { HeartsBand } from '@/components/brand/HeartsBand';
import { NicheTile } from '@/components/product/NicheTile';
import { ShopListing } from '@/components/shop/ShopListing';
import { searchHref } from '@/lib/search';
import { apiGet, getContent } from '@/lib/server';
import { readFilters } from '@/lib/shop';

export const metadata: Metadata = { title: 'search', robots: { index: false, follow: true } };

function first(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v)?.trim().slice(0, 80) ?? '';
}

/** Search results: query echo, results grid, and suggestions when nothing matches. */
export default async function SearchPage(props: PageProps<'/search'>) {
  const sp = await props.searchParams;
  const q = first(sp.q);
  const [{ categories }, content] = await Promise.all([
    apiGet<{ categories: CategorySummary[] }>('/catalog/categories'),
    getContent(),
  ]);
  const trendingSearches = content.navigation.trendingSearches;

  if (!q) {
    return (
      <HeartsBand aria-labelledby="search-title">
        <div className="page-x py-12 lg:py-20">
          <h1 id="search-title" className="h2 m-0">
            what are you <span className="script text-[42px] lg:text-[64px]">looking for?</span>
          </h1>
          <Suggestions categories={categories} trendingSearches={trendingSearches} />
        </div>
      </HeartsBand>
    );
  }

  return (
    <ShopListing
      basePath="/search"
      filters={readFilters(sp)}
      scope={{ q }}
      keep={{ q }}
      breadcrumb={[{ label: 'home', href: '/' }, { label: 'search' }]}
      title={`“${q}”`}
      whenEmpty={<Suggestions categories={categories} trendingSearches={trendingSearches} />}
    />
  );
}

function Suggestions({
  categories,
  trendingSearches,
}: {
  categories: CategorySummary[];
  trendingSearches: readonly string[];
}) {
  return (
    <div>
      <h2 className="eyebrow mt-8 mb-3 font-medium">try</h2>
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {trendingSearches.map((t) => (
          <li key={t}>
            <Link href={searchHref(t)} className="chip">
              {t}
            </Link>
          </li>
        ))}
      </ul>
      <h2 className="eyebrow mt-8 mb-3 font-medium">or browse</h2>
      <ul className="m-0 grid list-none grid-cols-3 gap-3 p-0 lg:grid-cols-8 lg:gap-5">
        {categories.map((c) => (
          <li key={c.id}>
            <NicheTile href={`/shop/${c.slug}`} label={c.name} count={c.productCount} compact />
          </li>
        ))}
      </ul>
    </div>
  );
}

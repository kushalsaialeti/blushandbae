import type {
  CategorySummary,
  CollectionDetail,
  HomeData,
  ProductDetail,
  ProductListResponse,
  ProductSummary,
  SectionInstance,
} from '@bb/shared';
import { CategoryIcon } from '@/components/brand/CategoryIcon';
import { toneFor } from '@/components/brand/Placeholder';
import { NicheTile } from '@/components/product/NicheTile';
import { apiGetOrNull, collectionTag } from '@/lib/server';
import { ProductRail } from '../ProductRail';
import { ProductGridView, SectionTitle } from './parts';

/** Products by slug, in that order (a hidden or deleted one is skipped). */
export async function productsBySlug(slugs: readonly string[]): Promise<ProductSummary[]> {
  const found = await Promise.all(
    slugs.map((s) =>
      apiGetOrNull<{ product: ProductDetail }>(`/catalog/products/${encodeURIComponent(s)}`, {
        tags: [`product:${s}`],
      }),
    ),
  );
  return found.flatMap((r) => (r ? [r.product] : []));
}

/** A collection's products (empty when it's hidden, out of its dates or gone). */
export async function collectionProducts(slug: string): Promise<ProductSummary[]> {
  const r = await apiGetOrNull<{ collection: CollectionDetail }>(
    `/catalog/collections/${encodeURIComponent(slug)}`,
    { tags: [collectionTag(slug)] },
  );
  return r?.collection.products ?? [];
}

async function listed(query: Record<string, string>): Promise<ProductSummary[]> {
  const r = await apiGetOrNull<ProductListResponse>(
    `/catalog/products?${new URLSearchParams(query).toString()}`,
  );
  return r?.items ?? [];
}

async function gridProducts(
  source: SectionInstance<'productGrid'>['props']['source'],
  limit: number,
  home: HomeData,
): Promise<ProductSummary[]> {
  switch (source.kind) {
    case 'newest':
      return listed({ sort: 'newest', limit: String(limit) });
    case 'bestsellers':
      return home.bestsellers;
    case 'collection':
      return collectionProducts(source.slug);
    case 'filter':
      return listed({
        sort: source.sort,
        limit: String(limit),
        ...(source.category ? { category: source.category } : {}),
        ...(source.tag ? { tag: source.tag } : {}),
        ...(source.inStockOnly ? { inStock: 'true' } : {}),
      });
  }
}

/** Products from a collection, a category or a tag, as a grid or a swipeable rail. */
export async function ProductGridSection({
  section,
  home,
}: {
  section: SectionInstance<'productGrid'>;
  home: HomeData;
}) {
  const p = section.props;
  const products = (await gridProducts(p.source, p.limit, home)).slice(0, p.limit);
  const id = `${section.id}-title`;
  if (p.layout === 'carousel') {
    return (
      <ProductRail
        id={id}
        eyebrow={p.eyebrow}
        before={p.heading.before}
        script={p.heading.script}
        after={p.heading.after}
        products={products}
        viewAllHref={p.viewAll?.href ?? null}
        viewAllLabel={p.viewAll?.label}
      />
    );
  }
  return (
    <ProductGridView
      id={id}
      eyebrow={p.eyebrow}
      heading={p.heading}
      products={products}
      viewAll={p.viewAll}
    />
  );
}

/** Ready hampers and bouquets, or the bundles picked. */
export async function BundlesSection({
  section,
  home,
}: {
  section: SectionInstance<'bundles'>;
  home: HomeData;
}) {
  const p = section.props;
  const products = p.slugs.length ? await productsBySlug(p.slugs) : home.hampers;
  return (
    <ProductGridView
      id={`${section.id}-title`}
      eyebrow={p.eyebrow}
      heading={p.heading}
      products={products.slice(0, 8)}
      viewAll={p.viewAll}
    />
  );
}

/** A sideways row of category arches. */
export function CategoryCarouselSection({
  section,
  categories,
}: {
  section: SectionInstance<'categoryCarousel'>;
  categories: readonly CategorySummary[];
}) {
  const p = section.props;
  const bySlug = new Map(categories.map((c) => [c.slug, c]));
  const shown = p.slugs.length
    ? p.slugs.flatMap((s) => {
        const c = bySlug.get(s);
        return c ? [c] : [];
      })
    : categories.filter((c) => !c.parentId);
  if (shown.length === 0) return null;
  const id = `${section.id}-title`;
  return (
    <section aria-labelledby={id} className="reveal pt-10 lg:pt-24">
      <div className="page-x">
        <SectionTitle id={id} eyebrow={p.eyebrow} heading={p.heading} />
      </div>
      <ul className="no-scrollbar m-0 mt-1 pt-3 flex snap-x list-none gap-3 overflow-x-auto px-5 pb-4 lg:mt-3 lg:pt-5 lg:gap-5 lg:px-[max(48px,calc((100vw-1440px)/2+48px))]">
        {shown.map((c) => (
          <li key={c.id} className="w-[120px] shrink-0 snap-start lg:w-[180px]">
            <NicheTile
              href={`/shop/${c.slug}`}
              label={c.name}
              icon={p.showIcons && c.icon ? <CategoryIcon name={c.icon} size={15} /> : undefined}
              count={c.productCount}
              tone={toneFor(c.slug)}
              image={c.heroImage}
              compact
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

import type { CategorySummary } from '@bb/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ShopListing } from '@/components/shop/ShopListing';
import { apiGet } from '@/lib/server';
import { CATEGORY_INTROS, STYLING_TIPS, readFilters } from '@/lib/shop';

async function findCategory(slug: string): Promise<CategorySummary | undefined> {
  const { categories } = await apiGet<{ categories: CategorySummary[] }>('/catalog/categories');
  return categories.find((c) => c.slug === slug);
}

export async function generateMetadata(props: PageProps<'/shop/[category]'>): Promise<Metadata> {
  const { category } = await props.params;
  const c = await findCategory(category);
  return c
    ? {
        title: c.name,
        description: CATEGORY_INTROS[c.slug],
        alternates: { canonical: `/shop/${c.slug}` },
      }
    : {};
}

export default async function CategoryPage(props: PageProps<'/shop/[category]'>) {
  const [{ category }, searchParams] = await Promise.all([props.params, props.searchParams]);
  const c = await findCategory(category);
  if (!c) notFound();
  return (
    <ShopListing
      basePath={`/shop/${c.slug}`}
      filters={readFilters(searchParams)}
      scope={{ category: c.slug }}
      breadcrumb={[
        { label: 'home', href: '/' },
        { label: 'shop', href: '/shop' },
        { label: c.name },
      ]}
      title={c.name}
      intro={CATEGORY_INTROS[c.slug]}
      tip={STYLING_TIPS[c.slug] ?? null}
      styleCategory={c.slug}
    />
  );
}

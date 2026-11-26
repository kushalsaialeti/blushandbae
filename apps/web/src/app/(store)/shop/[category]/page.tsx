import type { CategorySummary } from '@bb/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ShopListing } from '@/components/shop/ShopListing';
import { apiGet, getContent } from '@/lib/server';
import { readFilters } from '@/lib/shop';

const nonEmpty = (s: string | undefined) => (s === undefined || s === '' ? undefined : s);

async function findCategory(slug: string): Promise<CategorySummary | undefined> {
  const { categories } = await apiGet<{ categories: CategorySummary[] }>('/catalog/categories');
  return categories.find((c) => c.slug === slug);
}

export async function generateMetadata(props: PageProps<'/shop/[category]'>): Promise<Metadata> {
  const { category } = await props.params;
  const [c, content] = await Promise.all([findCategory(category), getContent()]);
  return c
    ? {
        title: c.name,
        description: nonEmpty(content.categories.pages[c.slug]?.intro),
        alternates: { canonical: `/shop/${c.slug}` },
      }
    : {};
}

export default async function CategoryPage(props: PageProps<'/shop/[category]'>) {
  const [{ category }, searchParams] = await Promise.all([props.params, props.searchParams]);
  const [c, content] = await Promise.all([findCategory(category), getContent()]);
  if (!c) notFound();
  const page = content.categories.pages[c.slug];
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
      intro={nonEmpty(page?.intro)}
      tip={page?.tip ?? null}
      styleCategory={c.slug}
    />
  );
}

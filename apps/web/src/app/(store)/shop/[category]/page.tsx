import type { CategorySummary } from '@bb/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CategoryIcon } from '@/components/brand/CategoryIcon';
import { ShopListing } from '@/components/shop/ShopListing';
import { apiGet, getContent } from '@/lib/server';
import { readFilters } from '@/lib/shop';

const nonEmpty = (s: string | undefined) => (s === undefined || s === '' ? undefined : s);

async function findCategory(
  slug: string,
): Promise<{ category?: CategorySummary; all: CategorySummary[] }> {
  const { categories } = await apiGet<{ categories: CategorySummary[] }>('/catalog/categories');
  return { category: categories.find((c) => c.slug === slug), all: categories };
}

export async function generateMetadata(props: PageProps<'/shop/[category]'>): Promise<Metadata> {
  const { category } = await props.params;
  const [{ category: c }, content] = await Promise.all([findCategory(category), getContent()]);
  return c
    ? {
        title: c.name,
        description: nonEmpty(content.categories.pages[c.slug]?.intro) ?? nonEmpty(c.description),
        alternates: { canonical: `/shop/${c.slug}` },
      }
    : {};
}

export default async function CategoryPage(props: PageProps<'/shop/[category]'>) {
  const [{ category }, searchParams] = await Promise.all([props.params, props.searchParams]);
  const [{ category: c, all }, content] = await Promise.all([findCategory(category), getContent()]);
  if (!c) notFound();
  const page = content.categories.pages[c.slug];
  const parent = all.find((p) => p.id === c.parentId);
  const children = all.filter((x) => x.parentId === c.id && x.productCount > 0);
  return (
    <ShopListing
      basePath={`/shop/${c.slug}`}
      filters={readFilters(searchParams)}
      scope={{ category: c.slug }}
      breadcrumb={[
        { label: 'home', href: '/' },
        { label: 'shop', href: '/shop' },
        ...(parent ? [{ label: parent.name, href: `/shop/${parent.slug}` }] : []),
        { label: c.name },
      ]}
      title={c.name}
      intro={nonEmpty(page?.intro) ?? nonEmpty(c.description)}
      subNav={
        children.length ? (
          <nav aria-label={`Inside ${c.name}`} className="mt-3">
            <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
              {children.map((x) => (
                <li key={x.id}>
                  <Link href={`/shop/${x.slug}`} className="chip h-[38px] gap-1.5 px-4 text-[14px]">
                    <CategoryIcon name={x.icon} />
                    {x.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null
      }
      tip={page?.tip ?? null}
      styleCategory={c.slug}
    />
  );
}

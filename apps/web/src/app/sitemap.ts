import {
  mediaBaseUrl,
  type CategorySummary,
  type CollectionSummary,
  type Paged,
  type ProductSummary,
} from '@bb/shared';
import type { MetadataRoute } from 'next';
import { apiGet, getContent } from '@/lib/server';
import { publishedPolicies } from '@/lib/site-content';
import { absoluteUrl } from '@/lib/site';

export const revalidate = 3600;

const STATIC = [
  '/',
  '/shop',
  '/gifting',
  '/gifting/build',
  '/gifting/finder',
  '/about',
  '/contact',
  '/track',
];

async function allProducts(): Promise<ProductSummary[]> {
  const out: ProductSummary[] = [];
  for (let page = 1; page <= 40; page++) {
    const r = await apiGet<Paged<ProductSummary>>(`/catalog/products?limit=50&page=${page}`, {
      revalidate: 3600,
    });
    out.push(...r.items);
    if (out.length >= r.total || r.items.length === 0) break;
  }
  return out;
}

/** Every public page (section 12): static pages, categories, collections, products, policies. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages: MetadataRoute.Sitemap = [
    ...STATIC.map((p) => ({ url: absoluteUrl(p), changeFrequency: 'weekly' as const })),
    ...publishedPolicies((await getContent()).pages).map((s) => ({
      url: absoluteUrl(`/policies/${s}`),
    })),
  ];
  try {
    const [{ categories }, { collections }, products] = await Promise.all([
      apiGet<{ categories: CategorySummary[] }>('/catalog/categories', { revalidate: 3600 }),
      apiGet<{ collections: CollectionSummary[] }>('/catalog/collections', { revalidate: 3600 }),
      allProducts(),
    ]);
    pages.push(
      ...categories.map((c) => ({
        url: absoluteUrl(`/shop/${c.slug}`),
        changeFrequency: 'daily' as const,
      })),
      ...collections.map((c) => ({ url: absoluteUrl(`/collections/${c.slug}`) })),
      ...products.map((p) => ({
        url: absoluteUrl(`/products/${p.slug}`),
        ...(p.images[0] ? { images: [mediaBaseUrl(p.images[0])] } : {}),
      })),
    );
  } catch (err: unknown) {
    // The API being down must not break the sitemap; the static pages still list.
    console.error('sitemap: catalogue unavailable', err);
  }
  return pages;
}

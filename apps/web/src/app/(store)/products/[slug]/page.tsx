import { mediaBaseUrl, type ProductDetail } from '@bb/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ProductRail } from '@/components/home/ProductRail';
import { CompleteTheSet } from '@/components/product/CompleteTheSet';
import { ProductView } from '@/components/product/ProductView';
import { ReviewsSection } from '@/components/product/ReviewsSection';
import { breadcrumbLd, JsonLd } from '@/components/seo/JsonLd';
import { apiGetOrNull, getStorefrontSettings } from '@/lib/server';
import { absoluteUrl } from '@/lib/site';

/** Fields added in Phase 4: a response cached before then lacks them. */
type CachedDetail = Omit<ProductDetail, 'shortDescription' | 'brand' | 'specs' | 'imageAlts'> &
  Partial<Pick<ProductDetail, 'shortDescription' | 'brand' | 'specs' | 'imageAlts'>>;

async function load(slug: string): Promise<{ product: ProductDetail } | null> {
  const data = await apiGetOrNull<{ product: CachedDetail }>(
    `/catalog/products/${encodeURIComponent(slug)}`,
    { tags: [`product:${slug}`] },
  );
  if (!data) return null;
  const p = data.product;
  return {
    product: {
      ...p,
      shortDescription: p.shortDescription ?? '',
      brand: p.brand ?? null,
      specs: p.specs ?? [],
      imageAlts: p.imageAlts ?? [],
    },
  };
}

export async function generateMetadata(props: PageProps<'/products/[slug]'>): Promise<Metadata> {
  const { slug } = await props.params;
  const data = await load(slug);
  if (!data) return {};
  const p = data.product;
  const first = p.images[0];
  // Share previews and search engines get the plain link (no #fp= focal point).
  const image = first ? mediaBaseUrl(first) : undefined;
  return {
    // The admin's search title is used as written (no " · blush & bae" suffix added).
    title: p.seoTitle ? { absolute: p.seoTitle } : p.name.toLowerCase(),
    description: p.seoDescription ?? (p.description || undefined),
    alternates: { canonical: `/products/${p.slug}` },
    openGraph: {
      title: `${p.name} · blush & bae`,
      description: p.description || undefined,
      url: `/products/${p.slug}`,
      ...(image ? { images: [{ url: image, alt: p.name }] } : {}),
    },
  };
}

/** schema.org Product with an offer per variant (prices in INR, availability from stock). */
function productLd(p: ProductDetail): Record<string, unknown> {
  const url = absoluteUrl(`/products/${p.slug}`);
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.name,
    description: p.description || undefined,
    image: p.images.length ? p.images.map(mediaBaseUrl) : undefined,
    url,
    category: p.category.name,
    brand: { '@type': 'Brand', name: 'blush & bae' },
    offers: p.variants.map((v) => ({
      '@type': 'Offer',
      sku: v.sku,
      name: v.name === 'default' ? p.name : `${p.name}, ${v.name}`,
      price: (v.price / 100).toFixed(2),
      priceCurrency: 'INR',
      availability: v.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      url,
    })),
    ...(p.rating
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: p.rating.average,
            reviewCount: p.rating.count,
          },
        }
      : {}),
  };
}

/** Product detail (PDP.html / PDPMobile.html). */
export default async function ProductPage(props: PageProps<'/products/[slug]'>) {
  const { slug } = await props.params;
  const [data, settings] = await Promise.all([load(slug), getStorefrontSettings()]);
  if (!data) notFound();
  const p = data.product;
  return (
    <>
      <JsonLd data={productLd(p)} />
      <JsonLd
        data={breadcrumbLd([
          { name: 'home', url: absoluteUrl('/') },
          { name: p.category.name, url: absoluteUrl(`/shop/${p.category.slug}`) },
          { name: p.name, url: absoluteUrl(`/products/${p.slug}`) },
        ])}
      />
      <nav aria-label="Breadcrumb" className="page-x muted hidden pt-5 text-[13px] lg:block">
        <ol className="m-0 flex list-none gap-1 p-0">
          <li>
            <Link href="/">home</Link> /
          </li>
          <li>
            <Link href={`/shop/${p.category.slug}`}>{p.category.name}</Link> /
          </li>
          <li aria-current="page" className="font-medium text-ink">
            {p.name.toLowerCase()}
          </li>
        </ol>
      </nav>
      <ProductView product={p} settings={settings} />
      <CompleteTheSet product={p} />
      <ReviewsSection product={p} />
      <div className="pb-24">
        <ProductRail
          id="related-title"
          eyebrow="more like this"
          before="you may also"
          script="love"
          products={p.related}
          viewAllHref={`/shop/${p.category.slug}`}
        />
      </div>
    </>
  );
}

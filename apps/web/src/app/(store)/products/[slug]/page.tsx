import type { ProductDetail } from '@bb/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ProductRail } from '@/components/home/ProductRail';
import { CompleteTheSet } from '@/components/product/CompleteTheSet';
import { ProductView } from '@/components/product/ProductView';
import { ReviewsSection } from '@/components/product/ReviewsSection';
import { apiGetOrNull, getStorefrontSettings } from '@/lib/server';

async function load(slug: string) {
  return apiGetOrNull<{ product: ProductDetail }>(`/catalog/products/${encodeURIComponent(slug)}`, {
    tags: [`product:${slug}`],
  });
}

export async function generateMetadata(props: PageProps<'/products/[slug]'>): Promise<Metadata> {
  const { slug } = await props.params;
  const data = await load(slug);
  if (!data) return {};
  const p = data.product;
  return { title: p.name.toLowerCase(), description: p.description || undefined };
}

/** Product detail (PDP.html / PDPMobile.html). */
export default async function ProductPage(props: PageProps<'/products/[slug]'>) {
  const { slug } = await props.params;
  const [data, settings] = await Promise.all([load(slug), getStorefrontSettings()]);
  if (!data) notFound();
  const p = data.product;
  return (
    <>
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

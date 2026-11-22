import type { CollectionDetail } from '@bb/shared';
import type { Metadata } from 'next';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { HeartsBand } from '@/components/brand/HeartsBand';
import { Ornament } from '@/components/brand/Ornament';
import { Placeholder } from '@/components/brand/Placeholder';
import { ShopListing } from '@/components/shop/ShopListing';
import { splitScript } from '@/lib/format';
import { apiGetOrNull } from '@/lib/server';
import { readFilters } from '@/lib/shop';

async function load(slug: string) {
  return apiGetOrNull<{ collection: CollectionDetail }>(
    `/catalog/collections/${encodeURIComponent(slug)}`,
  );
}

export async function generateMetadata(props: PageProps<'/collections/[slug]'>): Promise<Metadata> {
  const { slug } = await props.params;
  const data = await load(slug);
  if (!data) return {};
  const c = data.collection;
  return {
    title: c.title,
    description: c.story || undefined,
    alternates: { canonical: `/collections/${c.slug}` },
    openGraph: {
      title: `${c.title} · blush & bae`,
      url: `/collections/${c.slug}`,
      ...(c.heroImage ? { images: [{ url: c.heroImage, alt: c.title }] } : {}),
    },
  };
}

/** Collection: an editorial hero with the story, then the curated grid (filterable). */
export default async function CollectionPage(props: PageProps<'/collections/[slug]'>) {
  const [{ slug }, searchParams] = await Promise.all([props.params, props.searchParams]);
  const data = await load(slug);
  if (!data) notFound();
  const c = data.collection;
  const title = splitScript(c.title);
  return (
    <>
      <HeartsBand aria-labelledby="collection-title">
        <div className="page-x grid items-center gap-6 py-8 lg:grid-cols-[7fr_5fr] lg:gap-14 lg:py-16">
          <div>
            <div className="eyebrow">
              the {c.title} edit · {c.productCount} pieces
            </div>
            <h1 id="collection-title" className="display mt-3 mb-0 text-[44px] lg:text-[80px]">
              {title.plain}
              <span className="script text-[58px] tracking-normal lg:text-[104px]">
                {title.script}
              </span>
            </h1>
            {c.story ? (
              <p className="muted mt-4 mb-0 max-w-[520px] text-[17px] leading-[1.65]">{c.story}</p>
            ) : null}
            <Ornament className="mt-6 max-w-[320px]" />
          </div>
          <div className="relative mx-auto hidden aspect-[3/4] w-full max-w-[360px] overflow-hidden rounded-[999px_999px_14px_14px] lg:block">
            {c.heroImage ? (
              <Image
                src={c.heroImage}
                alt=""
                fill
                sizes="360px"
                className="object-cover"
                priority
              />
            ) : (
              <Placeholder tone="t3" className="absolute inset-0" />
            )}
          </div>
        </div>
      </HeartsBand>
      <ShopListing
        basePath={`/collections/${c.slug}`}
        filters={readFilters(searchParams)}
        scope={{ collection: c.slug }}
        breadcrumb={[{ label: 'home', href: '/' }, { label: 'collections' }, { label: c.title }]}
        title="shop the edit"
        titleAs="h2"
      />
    </>
  );
}

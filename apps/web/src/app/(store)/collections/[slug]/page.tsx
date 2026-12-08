import { mediaBaseUrl, type CollectionDetail } from '@bb/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CollectionView } from '@/components/shop/CollectionView';
import { ShopListing } from '@/components/shop/ShopListing';
import { apiGetOrNull, collectionTag } from '@/lib/server';
import { SectionList, sectionData } from '@/components/home/sections/SectionList';
import { readFilters } from '@/lib/shop';

async function load(slug: string) {
  const r = await apiGetOrNull<{ collection: CollectionDetail }>(
    `/catalog/collections/${encodeURIComponent(slug)}`,
    // Saving this collection's landing refreshes just this tag.
    { tags: [collectionTag(slug)] },
  );
  if (!r) return null;
  // A response cached before landings existed has none.
  const landing = (r.collection as Partial<CollectionDetail>).landing ?? [];
  return { collection: { ...r.collection, landing } };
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
      ...(c.heroImage ? { images: [{ url: mediaBaseUrl(c.heroImage), alt: c.title }] } : {}),
    },
  };
}

/**
 * Collection: an editorial hero with the story, the landing sections the admin added, then the
 * curated grid (filterable).
 */
export default async function CollectionPage(props: PageProps<'/collections/[slug]'>) {
  const [{ slug }, searchParams] = await Promise.all([props.params, props.searchParams]);
  const data = await load(slug);
  if (!data) notFound();
  const c = data.collection;
  return (
    <CollectionView
      collection={c}
      landing={
        c.landing.length ? <SectionList sections={c.landing} data={await sectionData()} /> : null
      }
      listing={
        <ShopListing
          basePath={`/collections/${c.slug}`}
          filters={readFilters(searchParams)}
          scope={{ collection: c.slug }}
          breadcrumb={[{ label: 'home', href: '/' }, { label: 'collections' }, { label: c.title }]}
          title="shop the edit"
          titleAs="h2"
        />
      }
    />
  );
}

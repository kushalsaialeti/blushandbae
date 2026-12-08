import type { CollectionDetail } from '@bb/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SectionList, sectionData } from '@/components/home/sections/SectionList';
import { LiveSections } from '@/components/preview/LiveSections';
import { PreviewBridge } from '@/components/preview/PreviewBridge';
import { PreviewBar, PreviewSignIn } from '@/components/preview/PreviewNotice';
import { CollectionView } from '@/components/shop/CollectionView';
import { ShopListing } from '@/components/shop/ShopListing';
import { adminCollections, adminWith } from '@/lib/admin-server';
import { apiGetPrivate } from '@/lib/server';
import { readFilters } from '@/lib/shop';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'draft preview',
  robots: { index: false, follow: false },
};

/**
 * /api/admin/preview/collection?slug= (a static route, so the /api proxy doesn't take it; under /api/admin, where the admin cookie is sent): a collection page with its landing sections as saved, for
 * signed-in admins with the products permission; the builder's unsaved edits replace them live.
 * A hidden or out-of-dates collection still previews (without its products).
 */
export default async function CollectionPreviewPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  if (!(await adminWith('products'))) return <PreviewSignIn />;
  const [admin, live, data] = await Promise.all([
    adminCollections(),
    apiGetPrivate<{ collection: CollectionDetail }>(
      `/catalog/collections/${encodeURIComponent(slug)}`,
    ),
    sectionData(),
  ]);
  const saved = admin?.collections.find((c) => c.slug === slug);
  if (!saved) notFound();
  const collection: CollectionDetail = live?.collection ?? {
    id: saved.id,
    slug: saved.slug,
    title: saved.title,
    story: saved.story,
    heroImage: saved.heroImage,
    productCount: 0,
    products: [],
    landing: [],
  };
  return (
    <>
      <PreviewBar
        until="saved"
        note={live ? undefined : 'This collection isn’t showing on the shop right now.'}
      />
      <PreviewBridge />
      <CollectionView
        collection={collection}
        landing={
          <LiveSections target={{ kind: 'collection', slug }}>
            <SectionList sections={saved.landing.sections} data={data} />
          </LiveSections>
        }
        listing={
          live ? (
            <ShopListing
              basePath={`/collections/${slug}`}
              filters={readFilters({})}
              scope={{ collection: slug }}
              breadcrumb={[
                { label: 'home', href: '/' },
                { label: 'collections' },
                { label: collection.title },
              ]}
              title="shop the edit"
              titleAs="h2"
            />
          ) : null
        }
      />
    </>
  );
}

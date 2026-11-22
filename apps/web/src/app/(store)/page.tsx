import type { CollectionDetail, HomeData, ProductSummary } from '@bb/shared';
import type { Metadata } from 'next';
import { CategoryNiches, CategoryStories } from '@/components/home/CategoryNiches';
import { CuratedAesthetics } from '@/components/home/CuratedAesthetics';
import { Customisation } from '@/components/home/Customisation';
import { GiftingPromo } from '@/components/home/GiftingPromo';
import { HampersBand } from '@/components/home/HampersBand';
import { Hero } from '@/components/home/Hero';
import { InstagramStrip } from '@/components/home/InstagramStrip';
import { Newsletter } from '@/components/home/Newsletter';
import { ProductRail } from '@/components/home/ProductRail';
import { ShopTheLook } from '@/components/home/ShopTheLook';
import { Trending } from '@/components/home/Trending';
import { isLive } from '@/lib/routes';
import { apiGet, apiGetOrNull, getStorefrontSettings } from '@/lib/server';

export const metadata: Metadata = { alternates: { canonical: '/' } };

function dedupe(...lists: (readonly ProductSummary[])[]): ProductSummary[] {
  const seen = new Set<string>();
  return lists.flat().filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
}

/** Home: the 14 sections of section 5.1, in order (announcement bar, header, footer are the layout). */
export default async function HomePage() {
  const [home, look, settings] = await Promise.all([
    apiGet<HomeData>('/catalog/home'),
    apiGetOrNull<{ collection: CollectionDetail }>('/catalog/collections/the-brunch-look'),
    getStorefrontSettings(),
  ]);
  return (
    <>
      <Hero featured={home.newArrivals} />
      <CategoryStories categories={home.categories} />
      <CategoryNiches categories={home.categories} />
      <ProductRail
        id="new-title"
        eyebrow="just landed"
        before="new"
        script="arrivals"
        products={home.newArrivals}
        viewAllHref="/shop?sort=newest"
      />
      <CuratedAesthetics collections={home.collections} />
      <Trending
        trending={dedupe(home.newArrivals, home.bestsellers)}
        bestsellers={home.bestsellers}
        gifts={home.gifts}
      />
      <HampersBand hampers={home.hampers} />
      {look ? <ShopTheLook look={look.collection} /> : null}
      {/* The studio promo returns with the Gifting Studio itself (Phase 5). */}
      {isLive('/gifting/build') ? <GiftingPromo /> : null}
      <Customisation />
      <InstagramStrip />
      <Newsletter offer={settings.welcomeOffer} />
    </>
  );
}

import type {
  CategorySummary,
  CollectionDetail,
  HomeData,
  HomeSectionId,
  ProductDetail,
  ProductSummary,
} from '@bb/shared';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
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
import { apiGet, apiGetOrNull, getContent, getStorefrontSettings } from '@/lib/server';
import { tokenValues } from '@/lib/site-content';

export const metadata: Metadata = { alternates: { canonical: '/' } };

function dedupe(...lists: (readonly ProductSummary[])[]): ProductSummary[] {
  const seen = new Set<string>();
  return lists.flat().filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
}

const collection = (slug: string | null) =>
  slug
    ? apiGetOrNull<{ collection: CollectionDetail }>(
        `/catalog/collections/${encodeURIComponent(slug)}`,
        { tags: [`collection:${slug}`] },
      ).then((r) => r?.collection ?? null)
    : Promise.resolve(null);

/** Picked products for the hero chips (a deleted or hidden product is simply skipped). */
async function picked(slugs: readonly string[]): Promise<ProductSummary[]> {
  const found = await Promise.all(
    slugs.map((s) =>
      apiGetOrNull<{ product: ProductDetail }>(`/catalog/products/${encodeURIComponent(s)}`, {
        tags: [`product:${s}`],
      }),
    ),
  );
  return found.flatMap((r) => (r ? [r.product] : []));
}

/** The admin's category choice, in its order; empty = the first seven. */
function chosenCategories(all: readonly CategorySummary[], slugs: readonly string[]) {
  if (slugs.length === 0) return all.slice(0, 7);
  const bySlug = new Map(all.map((c) => [c.slug, c]));
  return slugs.flatMap((s) => {
    const c = bySlug.get(s);
    return c ? [c] : [];
  });
}

/**
 * Home (section 5.1): the hero, then the sections in the order the admin set, without the ones
 * switched off. Every word comes from website content; products come from the catalogue.
 */
export default async function HomePage() {
  const [home, settings, content] = await Promise.all([
    apiGet<HomeData>('/catalog/home'),
    getStorefrontSettings(),
    getContent(),
  ]);
  const c = content.home;
  const [look, rail, chips] = await Promise.all([
    collection(c.look.collectionSlug),
    collection(c.newArrivals.collectionSlug),
    c.hero.chips.mode === 'pick'
      ? picked(c.hero.chips.slugs)
      : Promise.resolve(c.hero.chips.mode === 'newest' ? home.newArrivals.slice(0, 2) : []),
  ]);
  const categories = chosenCategories(home.categories, c.categories.slugs);

  const sections: Record<HomeSectionId, () => ReactNode> = {
    categories: () => (
      <>
        <CategoryStories categories={categories} />
        <CategoryNiches content={c.categories} categories={categories} />
      </>
    ),
    newArrivals: () => (
      <ProductRail
        id="new-title"
        eyebrow={c.newArrivals.eyebrow}
        before={c.newArrivals.heading.before}
        script={c.newArrivals.heading.script}
        after={c.newArrivals.heading.after}
        products={rail ? rail.products : home.newArrivals}
        viewAllHref={c.newArrivals.viewAll.href}
        viewAllLabel={c.newArrivals.viewAll.label}
      />
    ),
    aesthetics: () => <CuratedAesthetics content={c.aesthetics} collections={home.collections} />,
    trending: () => (
      <Trending
        content={c.trending}
        trending={dedupe(home.newArrivals, home.bestsellers)}
        bestsellers={home.bestsellers}
        gifts={home.gifts}
      />
    ),
    hampers: () => <HampersBand content={c.hampers} hampers={home.hampers} />,
    look: () => (look ? <ShopTheLook look={look} content={c.look} /> : null),
    studio: () => <GiftingPromo content={c.studio} />,
    customisation: () => <Customisation content={c.customisation} store={content.store} />,
    instagram: () => <InstagramStrip content={c.instagram} store={content.store} />,
    newsletter: () => <Newsletter content={c.newsletter} offer={settings.welcomeOffer} />,
  };

  return (
    <>
      <Hero hero={c.hero} chips={chips} tokens={tokenValues(settings, content.store)} />
      {c.sections
        .filter((s) => s.visible)
        .map((s) => (
          <div key={s.id} data-section={s.id} className="contents">
            {sections[s.id]()}
          </div>
        ))}
    </>
  );
}

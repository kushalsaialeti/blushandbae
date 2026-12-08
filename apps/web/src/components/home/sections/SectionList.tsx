/** The section renderers shared by the home page, collection landings and the draft preview. */
import type {
  CategorySummary,
  CollectionDetail,
  HomeData,
  ProductSummary,
  SectionInstance,
  SectionType,
  SiteContent,
  StorefrontSettings,
} from '@bb/shared';
import { Suspense, type ReactNode } from 'react';
import { CategoryNiches, CategoryStories } from '../CategoryNiches';
import { CuratedAesthetics } from '../CuratedAesthetics';
import { Customisation } from '../Customisation';
import { GiftingPromo } from '../GiftingPromo';
import { HampersBand } from '../HampersBand';
import { Hero } from '../Hero';
import { InstagramStrip } from '../InstagramStrip';
import { Newsletter } from '../Newsletter';
import { ProductRail } from '../ProductRail';
import { ShopTheLook } from '../ShopTheLook';
import { Trending } from '../Trending';
import { CountdownSection } from './Countdown';
import { SPACE_ABOVE } from './parts';
import {
  BundlesSection,
  CategoryCarouselSection,
  ProductGridSection,
  productsBySlug,
} from './ProductSections';
import {
  FaqSection,
  PromoImageSection,
  SplitBannerSection,
  TestimonialsSection,
  TrustBadgesSection,
  VideoHeroSection,
} from './PromoSections';
import { cn } from '@/lib/cn';
import {
  apiGet,
  apiGetOrNull,
  getContent,
  getStorefrontSettings,
  collectionTag,
} from '@/lib/server';
import { SectionBoundary } from './SectionBoundary';
import { tokenValues } from '@/lib/site-content';

function dedupe(...lists: (readonly ProductSummary[])[]): ProductSummary[] {
  const seen = new Set<string>();
  return lists.flat().filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
}

const collection = (slug: string | null) =>
  slug
    ? apiGetOrNull<{ collection: CollectionDetail }>(
        `/catalog/collections/${encodeURIComponent(slug)}`,
        { tags: [collectionTag(slug)] },
      ).then((r) => r?.collection ?? null)
    : Promise.resolve(null);

/** The admin's category choice, in its order; empty = the first seven top-level ones. */
function chosenCategories(all: readonly CategorySummary[], slugs: readonly string[]) {
  if (slugs.length === 0) return all.filter((c) => !c.parentId).slice(0, 7);
  const bySlug = new Map(all.map((c) => [c.slug, c]));
  return slugs.flatMap((s) => {
    const c = bySlug.get(s);
    return c ? [c] : [];
  });
}

export interface PageData {
  home: HomeData;
  settings: StorefrontSettings;
  content: SiteContent;
}

type Renderer<T extends SectionType> = (s: SectionInstance<T>, d: PageData) => ReactNode;

/**
 * One renderer per section type (a missing one fails the type check). Product and category
 * sections get names, prices and stock from the catalogue here, never from the content.
 */
const RENDERERS: { [T in SectionType]: Renderer<T> } = {
  hero: (s, d) => <HeroSection section={s} data={d} />,
  categories: (s, d) => {
    const categories = chosenCategories(d.home.categories, s.props.slugs);
    return (
      <>
        <CategoryStories categories={categories} />
        <CategoryNiches content={s.props} categories={categories} />
      </>
    );
  },
  newArrivals: (s, d) => <NewArrivalsSection section={s} home={d.home} />,
  aesthetics: (s, d) => <CuratedAesthetics content={s.props} collections={d.home.collections} />,
  trending: (s, d) => (
    <Trending
      content={s.props}
      trending={dedupe(d.home.newArrivals, d.home.bestsellers)}
      bestsellers={d.home.bestsellers}
      gifts={d.home.gifts}
    />
  ),
  hampers: (s, d) => <HampersBand content={s.props} hampers={d.home.hampers} />,
  look: (s) => <LookSection section={s} />,
  studio: (s) => <GiftingPromo content={s.props} />,
  customisation: (s, d) => <Customisation content={s.props} store={d.content.store} />,
  instagram: (s, d) => <InstagramStrip content={s.props} store={d.content.store} />,
  newsletter: (s, d) => <Newsletter content={s.props} offer={d.settings.welcomeOffer} />,
  splitBanner: (s) => <SplitBannerSection section={s} />,
  promoImage: (s) => <PromoImageSection section={s} />,
  productGrid: (s, d) => <ProductGridSection section={s} home={d.home} />,
  categoryCarousel: (s, d) => (
    <CategoryCarouselSection section={s} categories={d.home.categories} />
  ),
  faq: (s) => <FaqSection section={s} />,
  trustBadges: (s) => <TrustBadgesSection section={s} />,
  countdown: (s) =>
    s.props.endsAt && Date.parse(s.props.endsAt) > Date.now() ? (
      <CountdownSection section={s} />
    ) : null,
  videoHero: (s) => <VideoHeroSection section={s} />,
  bundles: (s, d) => <BundlesSection section={s} home={d.home} />,
  testimonials: (s) => <TestimonialsSection section={s} />,
};

async function HeroSection({
  section,
  data,
}: {
  section: SectionInstance<'hero'>;
  data: PageData;
}) {
  const { chips: c } = section.props;
  const chips =
    c.mode === 'pick'
      ? await productsBySlug(c.slugs)
      : c.mode === 'newest'
        ? data.home.newArrivals.slice(0, 2)
        : [];
  return (
    <Hero
      hero={section.props}
      chips={chips}
      tokens={tokenValues(data.settings, data.content.store)}
    />
  );
}

async function NewArrivalsSection({
  section,
  home,
}: {
  section: SectionInstance<'newArrivals'>;
  home: HomeData;
}) {
  const p = section.props;
  const rail = await collection(p.collectionSlug);
  return (
    <ProductRail
      id="new-title"
      eyebrow={p.eyebrow}
      before={p.heading.before}
      script={p.heading.script}
      after={p.heading.after}
      products={rail ? rail.products : home.newArrivals}
      viewAllHref={p.viewAll.href}
      viewAllLabel={p.viewAll.label}
    />
  );
}

async function LookSection({ section }: { section: SectionInstance<'look'> }) {
  const look = await collection(section.props.collectionSlug);
  return look ? <ShopTheLook look={look} content={section.props} /> : null;
}

/** Which screens show a section, and the space above it. */
function wrapperClass(s: SectionInstance): string {
  // The hero holds the page's h1, so it shows everywhere.
  const devices = s.type === 'hero' ? 'all' : s.layout.devices;
  const space = SPACE_ABOVE[s.layout.spaceAbove];
  return cn(
    space ? 'block' : 'contents',
    space,
    devices === 'desktop' && 'max-md:hidden',
    devices === 'mobile' && 'md:hidden',
  );
}

/**
 * The sections of a page in order, without the hidden ones. Each sits in its own boundary, so a
 * section that fails to render is left out and the rest of the page still shows.
 */
export function SectionList({
  sections,
  data,
}: {
  sections: readonly SectionInstance[];
  data: PageData;
}) {
  return sections
    .filter((s) => s.visible)
    .map((s) => {
      const render = RENDERERS[s.type] as Renderer<SectionType>;
      return (
        <div key={s.id} data-section={s.id} className={wrapperClass(s)}>
          <Suspense fallback={null}>
            <SectionBoundary id={s.id}>{render(s, data)}</SectionBoundary>
          </Suspense>
        </div>
      );
    });
}

/** What every page of sections needs: catalogue picks, checkout settings and the content. */
export async function sectionData(): Promise<PageData> {
  const [home, settings, content] = await Promise.all([
    apiGet<HomeData>('/catalog/home'),
    getStorefrontSettings(),
    getContent(),
  ]);
  return { home, settings, content };
}

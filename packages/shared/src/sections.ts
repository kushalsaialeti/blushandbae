/**
 * Page sections (content studio, Phase 5): the typed registry the home page is built from.
 * A page is an ordered list of section instances `{ id, type, visible, layout, props }`; each type
 * has one zod schema for its props (the only validation source), launch defaults, a label for the
 * builder and how many times it may appear on a page.
 *
 * No HTML, CSS or script anywhere: colours, spacing and layout are token enums. Product and
 * category sections store slugs and rules only; names, prices and stock always come from the
 * catalogue when the page is rendered. Store facts are never invented: sections whose words only
 * the owner can supply (FAQ, trust badges) start empty and show nothing until filled in.
 */
import { z } from 'zod';
import {
  CONTENT_TONES,
  contentImageSchema,
  contentSlugSchema as slugSchema,
  contentVideoSchema,
  h,
  headingSchema,
  linkSchema,
  required,
  text,
} from './content-fields';
import { CATALOG_SORTS } from './schemas';

// ---------- the sections the home page launched with ----------

const spotSchema = z.object({
  x: z.number().min(5).max(95),
  y: z.number().min(5).max(95),
});

const heroProps = z.object({
  eyebrow: text(60),
  /** "everything" / "she" / script "loves" / tagline "all in one place". */
  lineOne: required(30),
  lineTwo: text(30),
  script: required(20, 'Add the script word.'),
  tagline: text(60),
  body: text(400),
  primary: linkSchema,
  secondary: linkSchema.extend({ shortLabel: text(24), enabled: z.boolean() }),
  trust: z.array(required(50)).max(4),
  /** Product chips floating on the illustration: the newest two, or two picked products. */
  chips: z.object({
    mode: z.enum(['newest', 'pick', 'off']),
    slugs: z.array(slugSchema).max(2),
  }),
  note: z.object({ enabled: z.boolean(), text: text(80) }),
  image: contentImageSchema,
  imageAlt: required(160, 'Describe the image for screen readers.'),
});

const categoriesProps = z.object({
  eyebrow: text(40),
  heading: headingSchema,
  /** Empty = the first seven top-level categories in their admin order. */
  slugs: z.array(slugSchema).max(7),
});

const newArrivalsProps = z.object({
  eyebrow: text(40),
  heading: headingSchema,
  /** null = the newest products; a slug = that collection's products. */
  collectionSlug: slugSchema.nullable(),
  viewAll: linkSchema,
});

const aestheticsProps = z.object({
  eyebrow: text(40),
  heading: headingSchema,
  intro: text(200),
  tiles: z
    .array(
      z.object({
        collectionSlug: slugSchema,
        plain: required(30),
        script: text(20),
        tone: z.enum(CONTENT_TONES),
        image: contentImageSchema.nullable(),
      }),
    )
    .min(1, { message: 'Add at least one tile.' })
    .max(4),
});

const trendingProps = z.object({
  heading: headingSchema,
  tabs: z.object({ trending: required(30), bestsellers: required(30), gifts: required(30) }),
  viewAll: linkSchema,
});

const hampersProps = z.object({
  eyebrow: text(40),
  heading: headingSchema,
  body: text(300),
  primary: linkSchema,
  secondary: linkSchema.nullable(),
});

const lookProps = z.object({
  eyebrow: text(40),
  collectionSlug: slugSchema,
  spots: z.array(spotSchema).length(3),
});

const studioProps = z.object({
  eyebrow: text(40),
  heading: headingSchema,
  steps: z.array(z.object({ title: required(50), sub: text(80), short: required(20) })).length(3),
  note: text(40),
  primary: linkSchema,
  secondary: linkSchema.nullable(),
});

const customisationProps = z.object({
  eyebrow: text(40),
  heading: headingSchema,
  body: text(200),
  cta: linkSchema,
  sampleName: text(16),
  image: contentImageSchema.nullable(),
  storeEyebrow: text(30),
  storeHeading: headingSchema,
  storeImage: contentImageSchema.nullable(),
});

const instagramProps = z.object({
  eyebrow: text(40),
  heading: headingSchema,
  images: z.array(contentImageSchema).max(6),
});

const newsletterProps = z.object({
  eyebrow: text(40),
  /** Used when there's no first-order offer; with one, the heading names the discount. */
  heading: headingSchema,
  body: text(200),
  success: required(60),
});

// ---------- new section types ----------

/** Section backgrounds (approved colours only; deep rose carries paper text). */
export const SECTION_BACKGROUNDS = ['paper', 'blush', 'petal', 'deep'] as const;
export type SectionBackground = (typeof SECTION_BACKGROUNDS)[number];
export const SECTION_BACKGROUND_LABELS: Readonly<Record<SectionBackground, string>> = {
  paper: 'paper (plain)',
  blush: 'blush',
  petal: 'petal',
  deep: 'deep rose (light text)',
};

const describedImage = <T extends z.ZodRawShape>(shape: T) =>
  z
    .object(shape)
    .refine(
      (v: Record<string, unknown>) =>
        (v.image === null && v.mobileImage === null) ||
        (typeof v.imageAlt === 'string' && v.imageAlt.trim() !== ''),
      { message: 'Describe the image for screen readers.', path: ['imageAlt'] },
    );

const splitBannerProps = describedImage({
  eyebrow: text(40),
  heading: headingSchema,
  /** A shorter heading for phones; null = the same heading. */
  mobileHeading: headingSchema.nullable(),
  body: text(300),
  cta: linkSchema.nullable(),
  image: contentImageSchema.nullable(),
  /** A different crop for phones; null = the same image. */
  mobileImage: contentImageSchema.nullable(),
  imageAlt: text(160),
  imageSide: z.enum(['left', 'right']),
  background: z.enum(SECTION_BACKGROUNDS),
});

const promoImageProps = describedImage({
  image: contentImageSchema.nullable(),
  mobileImage: contentImageSchema.nullable(),
  imageAlt: text(160),
  /** The whole image links here (optional). */
  link: hrefOrNull(),
  shape: z.enum(['wide', 'tall']),
  caption: text(120),
});

function hrefOrNull() {
  return linkSchema.shape.href.nullable();
}

export const PRODUCT_SOURCE_KINDS = ['newest', 'bestsellers', 'collection', 'filter'] as const;

const productGridProps = z.object({
  eyebrow: text(40),
  heading: headingSchema,
  source: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('newest') }),
    z.object({ kind: z.literal('bestsellers') }),
    z.object({ kind: z.literal('collection'), slug: slugSchema }),
    z.object({
      kind: z.literal('filter'),
      /** A category (with its sub-categories), a tag, or both; sorted as chosen. */
      category: slugSchema.nullable(),
      tag: text(40).nullable(),
      sort: z.enum(CATALOG_SORTS),
      inStockOnly: z.boolean(),
    }),
  ]),
  layout: z.enum(['grid', 'carousel']),
  limit: z.number().int().min(2).max(12),
  viewAll: linkSchema.nullable(),
});

const categoryCarouselProps = z.object({
  eyebrow: text(40),
  heading: headingSchema,
  /** Empty = every top-level category in admin order. */
  slugs: z.array(slugSchema).max(12),
  showIcons: z.boolean(),
});

const faqProps = z.object({
  eyebrow: text(40),
  heading: headingSchema,
  items: z.array(z.object({ question: required(160), answer: required(1000) })).max(20),
});

export const TRUST_ICONS = [
  'truck',
  'gift',
  'shield',
  'heart',
  'sparkles',
  'package',
  'returns',
  'phone',
  'star',
  'leaf',
] as const;
export type TrustIcon = (typeof TRUST_ICONS)[number];

const trustBadgesProps = z.object({
  /** Only promises the shop keeps; the owner writes every one. */
  items: z
    .array(z.object({ icon: z.enum(TRUST_ICONS), title: required(40), text: text(100) }))
    .max(6),
});

const countdownProps = z.object({
  eyebrow: text(40),
  heading: headingSchema,
  body: text(200),
  /** Hidden when empty or once this time has passed. */
  endsAt: z.iso.datetime({ offset: true, message: 'Pick a date and time.' }).nullable(),
  cta: linkSchema.nullable(),
  background: z.enum(SECTION_BACKGROUNDS),
});

const videoHeroProps = z
  .object({
    eyebrow: text(40),
    heading: headingSchema,
    body: text(300),
    cta: linkSchema.nullable(),
    video: contentVideoSchema.nullable(),
    /** The still shown before play; null = the video's first frame. */
    poster: contentImageSchema.nullable(),
    mobilePoster: contentImageSchema.nullable(),
    videoLabel: text(160),
  })
  .refine((v) => v.video === null || v.videoLabel.trim() !== '', {
    message: 'Say what the video shows, for screen readers.',
    path: ['videoLabel'],
  });

const bundlesProps = z.object({
  eyebrow: text(40),
  heading: headingSchema,
  /** Empty = the shop's ready hampers and bouquets. */
  slugs: z.array(slugSchema).max(8),
  viewAll: linkSchema.nullable(),
});

const testimonialsProps = z.object({
  eyebrow: text(40),
  heading: headingSchema,
  /** Approved reviews only, with at least this many stars. */
  minRating: z.number().int().min(4).max(5),
  limit: z.number().int().min(3).max(9),
});

// ---------- registry ----------

export const SECTION_PROPS = {
  hero: heroProps,
  categories: categoriesProps,
  newArrivals: newArrivalsProps,
  aesthetics: aestheticsProps,
  trending: trendingProps,
  hampers: hampersProps,
  look: lookProps,
  studio: studioProps,
  customisation: customisationProps,
  instagram: instagramProps,
  newsletter: newsletterProps,
  splitBanner: splitBannerProps,
  promoImage: promoImageProps,
  productGrid: productGridProps,
  categoryCarousel: categoryCarouselProps,
  faq: faqProps,
  trustBadges: trustBadgesProps,
  countdown: countdownProps,
  videoHero: videoHeroProps,
  bundles: bundlesProps,
  testimonials: testimonialsProps,
} as const;

export type SectionType = keyof typeof SECTION_PROPS;
export const SECTION_TYPES = Object.keys(SECTION_PROPS) as SectionType[];
export type SectionProps<T extends SectionType> = z.infer<(typeof SECTION_PROPS)[T]>;

export const SECTION_GROUPS = ['hero', 'products', 'categories', 'promotions', 'trust'] as const;
export type SectionGroup = (typeof SECTION_GROUPS)[number];
export const SECTION_GROUP_LABELS: Readonly<Record<SectionGroup, string>> = {
  hero: 'first screen',
  products: 'products',
  categories: 'categories & collections',
  promotions: 'promotions',
  trust: 'trust & community',
};

export interface SectionInfo {
  label: string;
  group: SectionGroup;
  /** What it shows, in the "add a section" list. */
  description: string;
  /** How many may be on one page (the original sections carry fixed ids, so one each). */
  max: number;
}

export const SECTION_INFO: Readonly<Record<SectionType, SectionInfo>> = {
  hero: {
    label: 'hero',
    group: 'hero',
    description: 'The big first screen with the page’s main heading.',
    max: 1,
  },
  videoHero: {
    label: 'video hero',
    group: 'hero',
    description: 'A heading beside a video that plays when tapped.',
    max: 3,
  },
  categories: {
    label: 'shop by category',
    group: 'categories',
    description: 'Category stories and arch tiles.',
    max: 1,
  },
  categoryCarousel: {
    label: 'category carousel',
    group: 'categories',
    description: 'A sideways row of category arches, with their icons.',
    max: 3,
  },
  aesthetics: {
    label: 'pick your era (collections)',
    group: 'categories',
    description: 'Up to four collection tiles.',
    max: 1,
  },
  newArrivals: {
    label: 'new arrivals rail',
    group: 'products',
    description: 'The newest products, or a collection’s.',
    max: 1,
  },
  trending: {
    label: 'what everyone’s adding (tabs)',
    group: 'products',
    description: 'Trending, bestsellers and gifts in tabs.',
    max: 1,
  },
  productGrid: {
    label: 'product grid or carousel',
    group: 'products',
    description: 'Products from a collection, a category or a tag.',
    max: 6,
  },
  bundles: {
    label: 'bundles',
    group: 'products',
    description: 'Ready hampers and bouquets, or the ones you pick.',
    max: 2,
  },
  hampers: {
    label: 'hampers band',
    group: 'products',
    description: 'A band with the three newest hampers.',
    max: 1,
  },
  look: {
    label: 'shop the look',
    group: 'products',
    description: 'A collection photo with numbered product spots.',
    max: 1,
  },
  splitBanner: {
    label: 'split banner',
    group: 'promotions',
    description: 'A photo beside a heading, text and a button.',
    max: 6,
  },
  promoImage: {
    label: 'promo image',
    group: 'promotions',
    description: 'One wide or tall picture, optionally a link.',
    max: 6,
  },
  countdown: {
    label: 'countdown',
    group: 'promotions',
    description: 'Time left until a sale or drop ends; hides itself afterwards.',
    max: 2,
  },
  studio: {
    label: 'gifting studio promo',
    group: 'promotions',
    description: 'The three steps of building a gift box.',
    max: 1,
  },
  customisation: {
    label: 'make it hers + visit the store',
    group: 'promotions',
    description: 'Personalisation and the store card.',
    max: 1,
  },
  trustBadges: {
    label: 'trust badges',
    group: 'trust',
    description: 'Short promises with icons. Only add what the shop keeps.',
    max: 2,
  },
  testimonials: {
    label: 'testimonials',
    group: 'trust',
    description: 'Approved customer reviews.',
    max: 2,
  },
  faq: {
    label: 'FAQ',
    group: 'trust',
    description: 'Questions and answers you write.',
    max: 2,
  },
  instagram: {
    label: 'instagram grid',
    group: 'trust',
    description: 'Up to six photos and the Instagram link.',
    max: 1,
  },
  newsletter: {
    label: 'the bae list (WhatsApp sign-up)',
    group: 'trust',
    description: 'The sign-up form.',
    max: 1,
  },
};

// ---------- layout (responsive) ----------

export const SECTION_DEVICES = ['all', 'desktop', 'mobile'] as const;
export type SectionDevices = (typeof SECTION_DEVICES)[number];
export const SECTION_DEVICE_LABELS: Readonly<Record<SectionDevices, string>> = {
  all: 'phones and computers',
  desktop: 'computers and tablets only',
  mobile: 'phones only',
};

/** Extra space above the section (each section keeps its own padding). */
export const SECTION_SPACING = ['none', 'sm', 'md', 'lg'] as const;
export type SectionSpacing = (typeof SECTION_SPACING)[number];
export const SECTION_SPACING_LABELS: Readonly<Record<SectionSpacing, string>> = {
  none: 'none',
  sm: 'a little',
  md: 'some',
  lg: 'a lot',
};

export const sectionLayoutSchema = z.object({
  devices: z.enum(SECTION_DEVICES),
  spaceAbove: z.enum(SECTION_SPACING),
});
export type SectionLayout = z.infer<typeof sectionLayoutSchema>;
export const DEFAULT_LAYOUT: SectionLayout = { devices: 'all', spaceAbove: 'none' };

// ---------- instances and the page ----------

export const sectionIdSchema = z
  .string()
  .regex(/^[a-z][a-zA-Z0-9-]{0,39}$/, { message: 'Invalid section id.' });

const instanceOf = <T extends SectionType>(type: T) =>
  z.object({
    id: sectionIdSchema,
    type: z.literal(type),
    visible: z.boolean(),
    layout: sectionLayoutSchema,
    props: SECTION_PROPS[type],
  });

export type SectionInstance<T extends SectionType = SectionType> = {
  [K in T]: {
    id: string;
    type: K;
    visible: boolean;
    layout: SectionLayout;
    props: SectionProps<K>;
  };
}[T];

/** One section on a page (typed: each `type` carries its own props). */
export const sectionInstanceSchema = z.discriminatedUnion(
  'type',
  SECTION_TYPES.map((t) => instanceOf(t)) as unknown as [
    ReturnType<typeof instanceOf<'hero'>>,
    ...ReturnType<typeof instanceOf<SectionType>>[],
  ],
) as unknown as z.ZodType<SectionInstance>;

export interface HomeContent {
  sections: SectionInstance[];
}

export const MAX_SECTIONS = 40;

/** Unique ids, each type within its limit and (for landings) of an allowed type. */
function checkPage(allowed: readonly SectionType[] | null) {
  return (page: { sections: SectionInstance[] }, ctx: z.RefinementCtx) => {
    const ids = new Set<string>();
    const counts = new Map<SectionType, number>();
    page.sections.forEach((s, i) => {
      if (allowed && !allowed.includes(s.type)) {
        ctx.addIssue({
          code: 'custom',
          message: `“${SECTION_INFO[s.type].label}” can’t go on this page.`,
          path: ['sections', i],
        });
      }
      if (ids.has(s.id)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Two sections share an id.',
          path: ['sections', i],
        });
      }
      ids.add(s.id);
      const n = (counts.get(s.type) ?? 0) + 1;
      counts.set(s.type, n);
      const { max, label } = SECTION_INFO[s.type];
      if (n > max) {
        ctx.addIssue({
          code: 'custom',
          message: `A page can have ${max === 1 ? 'one' : `at most ${String(max)}`} “${label}”.`,
          path: ['sections', i],
        });
      }
    });
  };
}

export const homeContentSchema: z.ZodType<HomeContent> = z
  .object({
    sections: z
      .array(sectionInstanceSchema)
      .max(MAX_SECTIONS, { message: `A page holds at most ${String(MAX_SECTIONS)} sections.` }),
  })
  .superRefine(checkPage(null));

/**
 * Sections a collection's landing page may add between its heading and its products. The page
 * already has its own h1 and product list, so the hero and the home-only bands aren't offered.
 */
export const LANDING_SECTION_TYPES = [
  'splitBanner',
  'promoImage',
  'videoHero',
  'countdown',
  'productGrid',
  'categoryCarousel',
  'bundles',
  'trustBadges',
  'testimonials',
  'faq',
] as const satisfies readonly SectionType[];
export const MAX_LANDING_SECTIONS = 12;

export interface CollectionLanding {
  sections: SectionInstance[];
}

export const collectionLandingSchema: z.ZodType<CollectionLanding> = z
  .object({
    sections: z.array(sectionInstanceSchema).max(MAX_LANDING_SECTIONS, {
      message: `A landing page holds at most ${String(MAX_LANDING_SECTIONS)} sections.`,
    }),
  })
  .superRefine(checkPage(LANDING_SECTION_TYPES));

export const EMPTY_LANDING: CollectionLanding = { sections: [] };

// ---------- defaults (the launch copy) ----------

export const SECTION_DEFAULTS: { readonly [T in SectionType]: SectionProps<T> } = {
  hero: {
    eyebrow: '♡ for her, always',
    lineOne: 'everything',
    lineTwo: 'she',
    script: 'loves',
    tagline: 'all in one place',
    body: 'Jewellery, handbags, watches, tumblers and cute gifts, picked for the girls who notice the little things. Packed by hand, with love.',
    primary: { label: 'shop new in', href: '/shop?sort=newest' },
    secondary: {
      label: 'build a gift box',
      shortLabel: 'gift box',
      href: '/gifting/build',
      enabled: true,
    },
    trust: [],
    chips: { mode: 'newest', slugs: [] },
    note: { enabled: true, text: 'new drop {dropSchedule} ♡' },
    image: '/brand/illustration.png',
    imageAlt: 'blush & bae illustration: a girl holding pink flowers',
  },
  categories: {
    eyebrow: 'shop by category',
    heading: h('find your', 'little', 'thing'),
    slugs: [],
  },
  newArrivals: {
    eyebrow: 'just landed',
    heading: h('new', 'arrivals'),
    collectionSlug: null,
    viewAll: { label: 'view all', href: '/shop?sort=newest' },
  },
  aesthetics: {
    eyebrow: 'curated aesthetics',
    heading: h('pick your', 'era'),
    intro: 'Four moods, styled head to toe. Shop the whole vibe or one piece at a time.',
    tiles: [
      {
        collectionSlug: 'coquette-edit',
        plain: 'coquette',
        script: '',
        tone: 'blush',
        image: null,
      },
      { collectionSlug: 'clean-girl', plain: 'clean girl', script: '', tone: 't4', image: null },
      { collectionSlug: 'old-money', plain: 'old money', script: '', tone: 'dark', image: null },
      { collectionSlug: 'desi-glam', plain: 'desi', script: 'glam', tone: 't3', image: null },
    ],
  },
  trending: {
    heading: h('what everyone’s', 'adding'),
    tabs: { trending: 'trending now', bestsellers: 'bestsellers', gifts: 'gifts she’ll love' },
    viewAll: { label: 'view all', href: '/shop' },
  },
  hampers: {
    eyebrow: 'hampers & bouquets',
    heading: h('chocolate bouquets, teddy hampers &', 'little surprises'),
    body: 'Ready-made gifts wrapped in our blush boxes and satin ribbons.',
    primary: { label: 'shop hampers', href: '/shop/hampers' },
    secondary: { label: 'build your own', href: '/gifting/build' },
  },
  look: {
    eyebrow: 'shop the look',
    collectionSlug: 'the-brunch-look',
    spots: [
      { x: 46, y: 24 },
      { x: 30, y: 62 },
      { x: 62, y: 66 },
    ],
  },
  studio: {
    eyebrow: 'the gifting studio',
    heading: h('build a box she’ll', 'screenshot'),
    steps: [
      { title: 'pick a box', sub: 'mini, classic or grand', short: 'pick a box' },
      {
        title: 'fill it with her favourites',
        sub: 'watch it come together, price updates as you go',
        short: 'fill it',
      },
      {
        title: 'wrap, write, send',
        sub: 'satin ribbon, handwritten note, prices hidden',
        short: 'wrap & send',
      },
    ],
    note: 'happy 21st, bestie ♡',
    primary: { label: 'start building', href: '/gifting/build' },
    secondary: { label: 'gift finder quiz', href: '/gifting/finder' },
  },
  customisation: {
    eyebrow: 'customisation ✨',
    heading: h('make it', 'hers'),
    body: 'Her name on a tumbler, an initial charm. Preview it live before you order.',
    cta: { label: 'personalise a gift', href: '/shop?style=personalised' },
    sampleName: 'ananya',
    image: null,
    storeEyebrow: 'visit us',
    storeHeading: h('come say', 'hi'),
    storeImage: null,
  },
  instagram: { eyebrow: '#blushandbae', heading: h('worn &', 'loved'), images: [] },
  newsletter: {
    eyebrow: 'the bae list',
    heading: h('join the', 'bae list'),
    body: 'Early access to new drops and restock alerts on WhatsApp. No spam, pinky promise.',
    success: 'you’re on the list ♡',
  },
  splitBanner: {
    eyebrow: '',
    heading: h('the', 'new', 'edit'),
    mobileHeading: null,
    body: '',
    cta: { label: 'shop now', href: '/shop' },
    image: null,
    mobileImage: null,
    imageAlt: '',
    imageSide: 'left',
    background: 'blush',
  },
  promoImage: {
    image: null,
    mobileImage: null,
    imageAlt: '',
    link: null,
    shape: 'wide',
    caption: '',
  },
  productGrid: {
    eyebrow: '',
    heading: h('picked', 'for you'),
    source: { kind: 'newest' },
    layout: 'grid',
    limit: 8,
    viewAll: { label: 'view all', href: '/shop' },
  },
  categoryCarousel: {
    eyebrow: '',
    heading: h('shop by', 'category'),
    slugs: [],
    showIcons: true,
  },
  faq: { eyebrow: '', heading: h('good to', 'know'), items: [] },
  trustBadges: { items: [] },
  countdown: {
    eyebrow: '',
    heading: h('ends', 'soon'),
    body: '',
    endsAt: null,
    cta: null,
    background: 'blush',
  },
  videoHero: {
    eyebrow: '',
    heading: h('see it', 'up close'),
    body: '',
    cta: null,
    video: null,
    poster: null,
    mobilePoster: null,
    videoLabel: '',
  },
  bundles: {
    eyebrow: '',
    heading: h('ready to', 'gift'),
    slugs: [],
    viewAll: { label: 'shop hampers', href: '/shop/hampers' },
  },
  testimonials: {
    eyebrow: '',
    heading: h('loved', 'by you'),
    minRating: 4,
    limit: 6,
  },
};

/** The home page's sections at launch, in order (their ids are their types). */
export const LAUNCH_SECTIONS = [
  'hero',
  'categories',
  'newArrivals',
  'aesthetics',
  'trending',
  'hampers',
  'look',
  'studio',
  'customisation',
  'instagram',
  'newsletter',
] as const satisfies readonly SectionType[];

/** A new instance of a type with its starting props. */
export function newSection<T extends SectionType>(type: T, id: string): SectionInstance<T> {
  return {
    id,
    type,
    visible: true,
    layout: { ...DEFAULT_LAYOUT },
    props: structuredClone(SECTION_DEFAULTS[type]),
  };
}

/** A section id not used on the page yet ("splitBanner-2", …). */
export function freeSectionId(type: SectionType, taken: readonly { id: string }[]): string {
  const used = new Set(taken.map((s) => s.id));
  if (!used.has(type)) return type;
  for (let n = 2; ; n++) {
    const id = `${type}-${String(n)}`;
    if (!used.has(id)) return id;
  }
}

export const DEFAULT_HOME: HomeContent = {
  sections: LAUNCH_SECTIONS.map((t) => newSection(t, t)),
};

// ---------- reading stored pages ----------

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Before Phase 5 the home page stored the hero apart, one object per fixed section and a
 * `sections` list of `{ id, visible }`. That shape becomes the same sections, in the same order.
 */
export function upgradeHome(stored: unknown): unknown {
  if (!isRecord(stored) || !isRecord(stored.hero) || !Array.isArray(stored.sections)) {
    return stored;
  }
  const order = (stored.sections as unknown[]).filter(isRecord);
  return {
    sections: [
      { id: 'hero', type: 'hero', visible: true, layout: DEFAULT_LAYOUT, props: stored.hero },
      ...order.map((s) => ({
        id: s.id,
        type: s.id,
        visible: s.visible,
        layout: DEFAULT_LAYOUT,
        props: typeof s.id === 'string' ? stored[s.id] : undefined,
      })),
    ],
  };
}

/**
 * A stored home page as the shop shows it: upgraded if it's the old shape, and any section that
 * no longer fits its schema is left out, so one broken section never takes the page down.
 * null when nothing usable is stored.
 */
export function readHome(stored: unknown): HomeContent | null {
  const page = upgradeHome(stored);
  if (!isRecord(page) || !Array.isArray(page.sections)) return null;
  const kept = (page.sections as unknown[]).flatMap((s) => {
    const r = sectionInstanceSchema.safeParse(s);
    return r.success ? [r.data] : [];
  });
  const checked = homeContentSchema.safeParse({ sections: kept });
  return checked.success ? checked.data : null;
}

/** A stored collection landing as the shop shows it (broken or disallowed sections left out). */
export function readLanding(stored: unknown): CollectionLanding {
  if (!isRecord(stored) || !Array.isArray(stored.sections)) return { sections: [] };
  const allowed: readonly SectionType[] = LANDING_SECTION_TYPES;
  const kept = (stored.sections as unknown[]).flatMap((s) => {
    const r = sectionInstanceSchema.safeParse(s);
    return r.success && allowed.includes(r.data.type) ? [r.data] : [];
  });
  const checked = collectionLandingSchema.safeParse({ sections: kept });
  return checked.success ? checked.data : { sections: [] };
}

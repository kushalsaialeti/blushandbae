/**
 * Website content managed from the admin (the CMS). Each block is one row in `site_content`,
 * validated by its zod schema here, so the API and the admin forms agree on what is allowed.
 * The defaults are the copy the shop launched with: a block nobody has saved yet shows these.
 *
 * Store facts are never invented (rule 8): anything the owner hasn't supplied is empty or null
 * and the storefront hides it.
 */
import { z } from 'zod';
import { FINDER_BUDGETS, FINDER_OCCASIONS, FINDER_VIBES } from './gifting';

// ---------- building blocks ----------

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { message: `Keep it under ${max} characters.` });
const required = (max: number, message = 'Fill this in.') => text(max).min(1, { message });
/** Optional fact: empty text is stored as null. */
const fact = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { message: `Keep it under ${max} characters.` })
    .nullable()
    .transform((v) => (v === '' ? null : v));

/** A page on this site ("/shop/jewellery?style=earrings"), a full https link, mailto: or tel:. */
export const hrefSchema = z
  .string()
  .trim()
  .min(1, { message: 'Add a link.' })
  .max(300)
  .refine(
    (v) => /^\/(?!\/)/.test(v) || /^https:\/\/[^\s]+$/.test(v) || /^(mailto|tel):\S+$/.test(v),
    {
      message: 'Use a page path like /shop, or a full https:// link.',
    },
  );

/** Store images come from Cloudinary (the storefront optimises only that host) or /brand/. */
export const contentImageSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (v) =>
      /^https:\/\/res\.cloudinary\.com\/[^\s]+$/.test(v) ||
      /^\/brand\/[\w./-]+\.(png|jpe?g|webp|avif|svg)$/i.test(v),
    { message: 'Upload the image, or paste a res.cloudinary.com link.' },
  );

export const linkSchema = z.object({ label: required(40), href: hrefSchema });
export type ContentLink = z.infer<typeof linkSchema>;

/** Headings: plain words, the one script word (or short phrase), then optional plain words. */
export const headingSchema = z.object({
  before: text(60),
  script: required(30, 'Add the script word.'),
  after: text(60),
});
export type ContentHeading = z.infer<typeof headingSchema>;

const slugSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { message: 'Pick one from the list.' });

export const CONTENT_TONES = ['blush', 't2', 't3', 't4', 'dark'] as const;
export type ContentTone = (typeof CONTENT_TONES)[number];

// ---------- home ----------

export const HOME_SECTION_IDS = [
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
] as const;
export type HomeSectionId = (typeof HOME_SECTION_IDS)[number];

export const HOME_SECTION_LABELS: Readonly<Record<HomeSectionId, string>> = {
  categories: 'shop by category',
  newArrivals: 'new arrivals rail',
  aesthetics: 'pick your era (collections)',
  trending: 'what everyone’s adding (tabs)',
  hampers: 'hampers band',
  look: 'shop the look',
  studio: 'gifting studio promo',
  customisation: 'make it hers + visit the store',
  instagram: 'instagram grid',
  newsletter: 'the bae list (WhatsApp sign-up)',
};

const spotSchema = z.object({
  x: z.number().min(5).max(95),
  y: z.number().min(5).max(95),
});

export const homeContentSchema = z.object({
  hero: z.object({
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
  }),
  sections: z
    .array(z.object({ id: z.enum(HOME_SECTION_IDS), visible: z.boolean() }))
    .refine(
      (list) =>
        list.length === HOME_SECTION_IDS.length &&
        HOME_SECTION_IDS.every((id) => list.some((s) => s.id === id)),
      { message: 'Every section must be listed exactly once.' },
    ),
  categories: z.object({
    eyebrow: text(40),
    heading: headingSchema,
    /** Empty = the first seven categories in their admin order. */
    slugs: z.array(slugSchema).max(7),
  }),
  newArrivals: z.object({
    eyebrow: text(40),
    heading: headingSchema,
    /** null = the newest products; a slug = that collection's products. */
    collectionSlug: slugSchema.nullable(),
    viewAll: linkSchema,
  }),
  aesthetics: z.object({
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
  }),
  trending: z.object({
    heading: headingSchema,
    tabs: z.object({ trending: required(30), bestsellers: required(30), gifts: required(30) }),
    viewAll: linkSchema,
  }),
  hampers: z.object({
    eyebrow: text(40),
    heading: headingSchema,
    body: text(300),
    primary: linkSchema,
    secondary: linkSchema.nullable(),
  }),
  look: z.object({
    eyebrow: text(40),
    collectionSlug: slugSchema,
    spots: z.array(spotSchema).length(3),
  }),
  studio: z.object({
    eyebrow: text(40),
    heading: headingSchema,
    steps: z.array(z.object({ title: required(50), sub: text(80), short: required(20) })).length(3),
    note: text(40),
    primary: linkSchema,
    secondary: linkSchema.nullable(),
  }),
  customisation: z.object({
    eyebrow: text(40),
    heading: headingSchema,
    body: text(200),
    cta: linkSchema,
    sampleName: text(16),
    image: contentImageSchema.nullable(),
    storeEyebrow: text(30),
    storeHeading: headingSchema,
    storeImage: contentImageSchema.nullable(),
  }),
  instagram: z.object({
    eyebrow: text(40),
    heading: headingSchema,
    images: z.array(contentImageSchema).max(6),
  }),
  newsletter: z.object({
    eyebrow: text(40),
    /** Used when there's no first-order offer; with one, the heading names the discount. */
    heading: headingSchema,
    body: text(200),
    success: required(60),
  }),
});
export type HomeContent = z.infer<typeof homeContentSchema>;

// ---------- announcement bar ----------

/**
 * Message placeholders filled from live settings, so amounts never go stale. A message whose
 * placeholder has no value right now (e.g. the prepaid saving is off) is hidden.
 */
export const CONTENT_TOKENS = [
  '{freeShipping}',
  '{prepaidSaving}',
  '{giftWrap}',
  '{dropSchedule}',
] as const;

export const announcementsContentSchema = z.object({
  messages: z
    .array(z.object({ text: required(90), href: hrefSchema.nullable(), enabled: z.boolean() }))
    .max(8),
  /** The single line shown on phones instead of the scrolling bar. */
  short: text(90),
});
export type AnnouncementsContent = z.infer<typeof announcementsContentSchema>;

// ---------- navigation ----------

const navLinkSchema = linkSchema.extend({ accent: z.boolean().default(false) });
const navColumnSchema = z.object({
  title: required(30),
  links: z.array(navLinkSchema).min(1, { message: 'Add at least one link.' }).max(10),
});
export type ContentNavLink = z.infer<typeof navLinkSchema>;
export type ContentNavColumn = z.infer<typeof navColumnSchema>;

export const navigationContentSchema = z.object({
  main: z.array(navLinkSchema).min(1).max(7),
  mega: z.array(navColumnSchema).max(4),
  megaPromo: z.object({
    enabled: z.boolean(),
    eyebrow: text(30),
    heading: headingSchema,
    link: linkSchema,
  }),
  mobile: z.array(navLinkSchema).min(1).max(14),
  footer: z.array(navColumnSchema).max(5),
  footerBlurb: text(240),
  footerNote: text(160),
  footerPayments: text(120),
  trendingSearches: z.array(required(30)).max(8),
});
export type NavigationContent = z.infer<typeof navigationContentSchema>;

// ---------- store facts ----------

export const storeContentSchema = z.object({
  tagline: required(120),
  instagramHandle: required(40),
  instagramUrl: hrefSchema,
  /** International format, digits only, e.g. 919876543210. */
  whatsappNumber: fact(15).refine((v) => v === null || /^\d{10,15}$/.test(v), {
    message: 'Digits only, with the country code, e.g. 919876543210.',
  }),
  whatsappHours: fact(60),
  dropSchedule: fact(60),
  dispatchPromise: fact(60),
  supportEmail: fact(120).refine((v) => v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
    message: 'Enter an email address.',
  }),
  supportPhone: fact(30),
  storeAddress: fact(240),
  storeHours: fact(80),
  mapsUrl: fact(300).refine((v) => v === null || /^https:\/\/\S+$/.test(v), {
    message: 'Paste the full https:// link.',
  }),
  businessName: fact(120),
  gstin: fact(15).refine((v) => v === null || /^[0-9A-Z]{15}$/.test(v), {
    message: 'A GSTIN is 15 letters and digits.',
  }),
  grievanceOfficer: fact(160),
});
export type StoreContent = z.infer<typeof storeContentSchema>;

// ---------- pages & policies ----------

export const POLICY_SLUGS = ['shipping', 'returns', 'cod', 'privacy', 'terms'] as const;
export type PolicySlug = (typeof POLICY_SLUGS)[number];

const paragraphsSchema = z.array(required(3000)).max(60);

export const pagesContentSchema = z.object({
  about: z.object({
    eyebrow: text(40),
    heading: headingSchema,
    intro: text(600),
    story: paragraphsSchema,
  }),
  contact: z.object({ eyebrow: text(40), heading: headingSchema, intro: text(300) }),
  /** Owner-written policy text. Shipping and COD also list the live checkout rules. */
  policies: z.object(
    Object.fromEntries(
      POLICY_SLUGS.map((s) => [
        s,
        z.object({ published: z.boolean(), paragraphs: paragraphsSchema }),
      ]),
    ) as Record<
      PolicySlug,
      z.ZodObject<{ published: z.ZodBoolean; paragraphs: typeof paragraphsSchema }>
    >,
  ),
  /** Short lines on product pages. Empty = not shown. */
  productLines: z.object({
    personalisedReturns: fact(160),
    damagedReplacement: fact(160),
  }),
});
export type PagesContent = z.infer<typeof pagesContentSchema>;

// ---------- category pages ----------

export const stylingTipSchema = z.object({
  eyebrow: text(30),
  plain: required(60),
  script: required(30, 'Add the script word.'),
  sub: text(80),
  href: hrefSchema,
  cta: required(30),
});
export type StylingTip = z.infer<typeof stylingTipSchema>;

export const categoriesContentSchema = z.object({
  pages: z.record(slugSchema, z.object({ intro: text(200), tip: stylingTipSchema.nullable() })),
});
export type CategoriesContent = z.infer<typeof categoriesContentSchema>;

// ---------- gifting studio ----------

const answerLabels = <T extends readonly string[]>(values: T) =>
  z.object(
    Object.fromEntries(values.map((v) => [v, required(30)])) as Record<
      T[number],
      ReturnType<typeof required>
    >,
  );

export const giftingContentSchema = z.object({
  studio: z.object({ eyebrow: text(40), heading: headingSchema }),
  finder: z.object({
    occasion: headingSchema,
    vibe: headingSchema,
    budget: headingSchema,
    occasions: answerLabels(FINDER_OCCASIONS),
    vibes: answerLabels(FINDER_VIBES),
    budgets: answerLabels(FINDER_BUDGETS),
  }),
});
export type GiftingContent = z.infer<typeof giftingContentSchema>;

// ---------- SEO ----------

export const seoContentSchema = z.object({
  title: required(70),
  description: required(200),
  shareImage: contentImageSchema.nullable(),
});
export type SeoContent = z.infer<typeof seoContentSchema>;

// ---------- registry ----------

export const CONTENT_SCHEMAS = {
  home: homeContentSchema,
  announcements: announcementsContentSchema,
  navigation: navigationContentSchema,
  store: storeContentSchema,
  pages: pagesContentSchema,
  categories: categoriesContentSchema,
  gifting: giftingContentSchema,
  seo: seoContentSchema,
} as const;

export type ContentKey = keyof typeof CONTENT_SCHEMAS;
export const CONTENT_KEYS = Object.keys(CONTENT_SCHEMAS) as ContentKey[];
export type SiteContent = { [K in ContentKey]: z.infer<(typeof CONTENT_SCHEMAS)[K]> };

export function isContentKey(value: string): value is ContentKey {
  return Object.hasOwn(CONTENT_SCHEMAS, value);
}

export const CONTENT_LABELS: Readonly<Record<ContentKey, string>> = {
  home: 'home page',
  announcements: 'announcement bar',
  navigation: 'menus & footer',
  store: 'store info & legal',
  pages: 'pages & policies',
  categories: 'category pages',
  gifting: 'gifting studio',
  seo: 'search & sharing',
};

/** A saved version of a block, newest first in the admin. */
export interface ContentVersion {
  id: string;
  createdAt: string;
  actorEmail: string | null;
}
export interface ContentBlockMeta {
  updatedAt: string | null;
  updatedBy: string | null;
}

// ---------- defaults (the launch copy) ----------

const h = (before: string, script: string, after = ''): ContentHeading => ({
  before,
  script,
  after,
});

export const DEFAULT_CONTENT: SiteContent = {
  home: {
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
    sections: HOME_SECTION_IDS.map((id) => ({ id, visible: true })),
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
  },
  announcements: {
    messages: [
      { text: '♡ free shipping above {freeShipping}', href: null, enabled: true },
      { text: 'new drop {dropSchedule}', href: null, enabled: true },
      { text: 'pay online & save {prepaidSaving}', href: null, enabled: true },
      { text: 'custom name tumblers now live', href: '/shop/tumblers', enabled: true },
      { text: 'gift wrap + handwritten note {giftWrap}', href: null, enabled: true },
    ],
    short: '♡ free shipping above {freeShipping} · UPI saves {prepaidSaving}',
  },
  navigation: {
    main: [
      { label: 'shop', href: '/shop', accent: false },
      { label: 'new in', href: '/shop?sort=newest', accent: false },
      { label: 'gifting studio', href: '/gifting', accent: false },
      { label: 'hampers & bouquets', href: '/shop/hampers', accent: false },
      { label: 'under ₹499', href: '/collections/under-499', accent: true },
    ],
    mega: [
      {
        title: 'jewellery',
        links: [
          { label: 'earrings', href: '/shop/jewellery?style=earrings', accent: false },
          { label: 'necklaces', href: '/shop/jewellery?style=necklaces', accent: false },
          { label: 'bracelets', href: '/shop/jewellery?style=bracelets', accent: false },
          { label: 'jhumkis', href: '/shop/jewellery?style=jhumkis', accent: false },
        ],
      },
      {
        title: 'bags & watches',
        links: [
          { label: 'shoulder bags', href: '/shop/handbags?style=shoulder%20bags', accent: false },
          { label: 'crochet bags', href: '/shop/handbags?style=crochet', accent: false },
          { label: 'mini bags', href: '/shop/handbags?style=mini', accent: false },
          { label: 'watches', href: '/shop/watches', accent: false },
          { label: 'bag charms', href: '/shop/bag-charms', accent: false },
        ],
      },
      {
        title: 'little things',
        links: [
          { label: 'tumblers', href: '/shop/tumblers', accent: false },
          { label: 'claw clips', href: '/shop/hair?style=claw%20clips', accent: false },
          {
            label: 'scrunchies & bows',
            href: '/shop/hair?style=scrunchies&style=bows',
            accent: false,
          },
          { label: 'lip & cheek', href: '/shop/beauty', accent: false },
          { label: 'keychains', href: '/shop/bag-charms?style=keychains', accent: false },
        ],
      },
      {
        title: 'shop by price',
        links: [
          { label: 'under ₹299', href: '/shop?max=29900', accent: false },
          { label: 'under ₹499', href: '/shop?max=49900', accent: false },
          { label: 'under ₹999', href: '/shop?max=99900', accent: false },
          { label: 'shop all →', href: '/shop', accent: false },
        ],
      },
    ],
    megaPromo: {
      enabled: true,
      eyebrow: 'gifting studio',
      heading: h('build her a box,', 'your way'),
      link: { label: 'gifting studio', href: '/gifting' },
    },
    mobile: [
      { label: 'new in', href: '/shop?sort=newest', accent: false },
      { label: 'jewellery', href: '/shop/jewellery', accent: false },
      { label: 'handbags', href: '/shop/handbags', accent: false },
      { label: 'watches', href: '/shop/watches', accent: false },
      { label: 'tumblers', href: '/shop/tumblers', accent: false },
      { label: 'bag charms', href: '/shop/bag-charms', accent: false },
      { label: 'hampers & bouquets', href: '/shop/hampers', accent: false },
      { label: 'gifting studio', href: '/gifting', accent: false },
      { label: 'under ₹499', href: '/collections/under-499', accent: false },
    ],
    footer: [
      {
        title: 'shop',
        links: [
          { label: 'new in', href: '/shop?sort=newest', accent: false },
          { label: 'jewellery', href: '/shop/jewellery', accent: false },
          { label: 'handbags', href: '/shop/handbags', accent: false },
          { label: 'watches', href: '/shop/watches', accent: false },
          { label: 'tumblers', href: '/shop/tumblers', accent: false },
          { label: 'bag charms', href: '/shop/bag-charms', accent: false },
        ],
      },
      {
        title: 'gifting',
        links: [
          { label: 'build a box', href: '/gifting/build', accent: false },
          { label: 'hampers', href: '/shop/hampers', accent: false },
          { label: 'bouquets', href: '/shop/hampers?style=bouquets', accent: false },
          { label: 'gift finder', href: '/gifting/finder', accent: false },
          { label: 'customisation', href: '/shop?style=personalised', accent: false },
        ],
      },
      {
        title: 'help',
        links: [
          { label: 'track order', href: '/track', accent: false },
          { label: 'shipping', href: '/policies/shipping', accent: false },
          { label: 'returns', href: '/policies/returns', accent: false },
          { label: 'cash on delivery', href: '/policies/cod', accent: false },
          { label: 'contact', href: '/contact', accent: false },
        ],
      },
      {
        title: 'about',
        links: [
          { label: 'our story', href: '/about', accent: false },
          { label: 'privacy', href: '/policies/privacy', accent: false },
          { label: 'terms', href: '/policies/terms', accent: false },
        ],
      },
    ],
    footerBlurb:
      'for her, always. jewellery, handbags, watches, tumblers & gifts, packed by hand in India.',
    footerNote: 'everything she loves, all in one place',
    footerPayments: 'UPI · cards · wallets · COD on eligible orders',
    trendingSearches: [
      'name tumbler',
      'pearl huggies',
      'claw clips',
      'teddy hamper',
      'bag charm',
      'under ₹499',
    ],
  },
  store: {
    tagline: 'Everything she loves, all in one place.',
    instagramHandle: '@blushandbae.in',
    instagramUrl: 'https://www.instagram.com/blushandbae.in',
    whatsappNumber: null,
    whatsappHours: null,
    dropSchedule: 'every friday, 7 pm',
    dispatchPromise: null,
    supportEmail: null,
    supportPhone: null,
    storeAddress: null,
    storeHours: null,
    mapsUrl: null,
    businessName: null,
    gstin: null,
    grievanceOfficer: null,
  },
  pages: {
    about: {
      eyebrow: '♡ for her, always',
      heading: h('our', 'story'),
      intro:
        'Jewellery, handbags, watches, tumblers and cute gifts, picked for the girls who notice the little things. Packed by hand, with love.',
      story: [],
    },
    contact: {
      eyebrow: 'contact',
      heading: h('come say', 'hi'),
      intro: 'Questions about an order, a gift or a custom name? We’d love to help.',
    },
    policies: {
      shipping: { published: true, paragraphs: [] },
      returns: { published: false, paragraphs: [] },
      cod: { published: true, paragraphs: [] },
      privacy: { published: false, paragraphs: [] },
      terms: { published: false, paragraphs: [] },
    },
    productLines: { personalisedReturns: null, damagedReplacement: null },
  },
  categories: {
    pages: {
      jewellery: {
        intro: 'Huggies, hoops, studs and jhumkis, from everyday to festive.',
        tip: {
          eyebrow: 'styling tip',
          plain: 'stack a huggie, a stud &',
          script: 'a cuff',
          sub: 'the ear party, sorted',
          href: '/shop/jewellery?style=earrings',
          cta: 'shop the stack',
        },
      },
      handbags: { intro: 'Crochet, pearl and potli bags, for brunch to sangeet.', tip: null },
      watches: { intro: 'Petite dials in rose gold and blush.', tip: null },
      tumblers: { intro: 'Her name, her colour, her coffee order.', tip: null },
      'bag-charms': { intro: 'Little things for her bag and keys.', tip: null },
      hair: {
        intro: 'Claw clips, bows and scrunchies in soft shades.',
        tip: {
          eyebrow: 'styling tip',
          plain: 'one bow, one clip,',
          script: 'done',
          sub: 'a two-minute coquette updo',
          href: '/shop/hair?style=bows',
          cta: 'shop bows',
        },
      },
      beauty: { intro: 'Lip oils and mini perfumes for her bag.', tip: null },
      hampers: { intro: 'Bouquets, teddies and ready-made boxes, wrapped in blush.', tip: null },
    },
  },
  gifting: {
    studio: { eyebrow: 'the gifting studio', heading: h('gifts,', 'made personal') },
    finder: {
      occasion: h('what’s the', 'occasion?'),
      vibe: h('her vibe', 'is…'),
      budget: h('your', 'budget?'),
      occasions: {
        birthday: 'birthday',
        'bestie day': 'bestie day',
        'just because': 'just because',
        anniversary: 'anniversary',
        festive: 'festive',
        congrats: 'congrats',
      },
      vibes: {
        coquette: 'coquette',
        'clean girl': 'clean girl',
        'desi glam': 'desi glam',
        'cosy homebody': 'cosy homebody',
        'college cutie': 'college cutie',
        'old money': 'old money',
      },
      budgets: { under_999: 'under ₹999', '1000_2000': '₹1,000–2,000', over_2000: '₹2,000+' },
    },
  },
  seo: {
    title: 'blush & bae · everything she loves, all in one place',
    description:
      'Jewellery, handbags, watches, tumblers, hampers and cute gifts, packed by hand in India.',
    shareImage: null,
  },
};

/**
 * A stored block checked against today's schema. Anything that no longer fits (an older shape)
 * falls back to the default for that block, so the storefront never breaks.
 */
export function readContentBlock<K extends ContentKey>(key: K, stored: unknown): SiteContent[K] {
  if (stored === undefined || stored === null) return DEFAULT_CONTENT[key];
  const parsed = CONTENT_SCHEMAS[key].safeParse(stored);
  return parsed.success ? (parsed.data as SiteContent[K]) : DEFAULT_CONTENT[key];
}

// ---------- placeholders ----------

export interface TokenValues {
  freeShipping: string | null;
  prepaidSaving: string | null;
  giftWrap: string | null;
  dropSchedule: string | null;
}

/** Fills {placeholders}; returns null when one of them has no value (the line is then hidden). */
export function fillTokens(template: string, values: TokenValues): string | null {
  const missing: string[] = [];
  const out = template.replace(
    /\{(freeShipping|prepaidSaving|giftWrap|dropSchedule)\}/g,
    (_m, k: string) => {
      const v = values[k as keyof TokenValues];
      if (v === null || v === '') missing.push(k);
      return v ?? '';
    },
  );
  return missing.length ? null : out.trim();
}

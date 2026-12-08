/**
 * Website content managed from the admin (the CMS). Each block is one `cms_documents` row: an
 * editable draft plus numbered, immutable published revisions (`cms_revisions`). Every block is
 * validated by its zod schema here, so the API and the admin forms agree on what is allowed.
 * The defaults are the copy the shop launched with: a block nobody has saved yet shows these.
 *
 * Store facts are never invented (rule 8): anything the owner hasn't supplied is empty or null
 * and the storefront hides it.
 */
import { z } from 'zod';
import {
  contentImageSchema,
  contentSlugSchema as slugSchema,
  fact,
  h,
  headingSchema,
  hrefSchema,
  linkSchema,
  required,
  text,
} from './content-fields';
import { FINDER_BUDGETS, FINDER_OCCASIONS, FINDER_VIBES } from './gifting';
import type { ContentReview, ContentSchedule, StorefrontRefreshStatus } from './publishing';
import { DEFAULT_HOME, homeContentSchema, readHome } from './sections';

// ---------- building blocks (content-fields.ts) ----------

export {
  CONTENT_TONES,
  contentImageSchema,
  contentVideoSchema,
  headingSchema,
  hrefSchema,
  linkSchema,
  type ContentHeading,
  type ContentLink,
  type ContentTone,
} from './content-fields';

// ---------- home (sections.ts) ----------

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

/** The stored shape of every block today; kept with each draft and revision (2: home sections). */
export const CONTENT_SCHEMA_VERSION = 2;

/** Where a published revision came from. */
export const REVISION_SOURCES = ['publish', 'migration', 'schedule'] as const;
export type RevisionSource = (typeof REVISION_SOURCES)[number];

export interface ContentAuthorship {
  at: string;
  by: string | null;
}

/** One block as the admin sees it: the working draft beside what the shop shows. */
export interface AdminContentBlock<K extends ContentKey = ContentKey> {
  /** The working copy the editor shows (the live content until someone saves a draft). */
  draft: SiteContent[K];
  /** What the shop shows: the published revision, or the launch text. */
  live: SiteContent[K];
  /** Send it back with every write; a mismatch means someone else saved in between. 0 = never saved. */
  draftRev: number;
  /** The draft differs from what the shop shows. */
  hasUnpublishedChanges: boolean;
  draftSaved: ContentAuthorship | null;
  published: (ContentAuthorship & { revision: number }) | null;
  /** A review request on the draft, or its answer (null when none is open). */
  review: ContentReview | null;
  /** Waiting publishes (soonest first) and ones that failed and still need a look. */
  schedules: ContentSchedule[];
  /** The storefront refresh after the last publish (null before any). */
  refresh: StorefrontRefreshStatus | null;
}
export type AdminContentBlocks = { [K in ContentKey]: AdminContentBlock<K> };

/** A published revision in a block's history, newest first. */
export interface ContentRevisionSummary {
  number: number;
  createdAt: string;
  actorEmail: string | null;
  summary: string;
  source: RevisionSource;
  /** The revision the shop shows now. */
  live: boolean;
}

/** PUT /admin/content/:key/draft */
export const contentDraftSchema = z.object({
  draftRev: z.number().int().min(0),
  data: z.unknown(),
});

/** POST /admin/content/:key/publish. The key makes a repeated request harmless. */
export const contentPublishSchema = z.object({
  draftRev: z.number().int().min(1),
  summary: text(200).default(''),
  idempotencyKey: z.uuid({ message: 'Invalid request id.' }),
});

/** Discard and restore only need to know which draft they replace. */
export const contentDraftRevSchema = z.object({ draftRev: z.number().int().min(0) });

/** Two block values are the same content (schema output keeps a stable key order). */
export function sameContent(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// ---------- defaults (the launch copy) ----------

export const DEFAULT_CONTENT: SiteContent = {
  home: DEFAULT_HOME,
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
  if (key === 'home') return (readHome(stored) ?? DEFAULT_CONTENT.home) as SiteContent[K];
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

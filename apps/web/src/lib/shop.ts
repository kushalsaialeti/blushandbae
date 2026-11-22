/**
 * Shop URL model (section 5.2): filters and sort live in the URL so listings are shareable and
 * server-rendered. ?style= (any of, OR) · ?tone= (one) · ?max= (paise) · ?inStock=1 · ?sort= ·
 * ?page= (how many pages are loaded). ?tag= from menu links counts as a style.
 */
import { CATALOG_SORTS, type CatalogSort } from '@bb/shared';

export const PAGE_SIZE = 24;
export const MAX_PAGES = 6;

export interface ShopFilters {
  styles: string[];
  tone: string | null;
  max: number | null;
  inStock: boolean;
  sort: CatalogSort;
  page: number;
}

export type SearchParamsInput = Record<string, string | string[] | undefined>;

const list = (v: string | string[] | undefined): string[] =>
  (Array.isArray(v) ? v : v ? [v] : []).map((s) => s.trim().toLowerCase()).filter(Boolean);

const first = (v: string | string[] | undefined): string | undefined =>
  Array.isArray(v) ? v[0] : v;

export function readFilters(sp: SearchParamsInput): ShopFilters {
  const sort = first(sp.sort);
  const max = Number(first(sp.max));
  const page = Number(first(sp.page));
  return {
    styles: [...new Set([...list(sp.style), ...list(sp.tag)])].slice(0, 20),
    tone: list(sp.tone)[0] ?? null,
    max: Number.isSafeInteger(max) && max > 0 ? max : null,
    inStock: first(sp.inStock) === '1',
    sort: CATALOG_SORTS.find((s) => s === sort) ?? 'featured',
    page: Number.isSafeInteger(page) && page > 1 ? Math.min(page, MAX_PAGES) : 1,
  };
}

/** The storefront URL for a set of filters (page 1 unless given). */
export function shopHref(
  basePath: string,
  f: ShopFilters,
  extra: Record<string, string> = {},
): string {
  const p = new URLSearchParams(extra);
  for (const s of f.styles) p.append('style', s);
  if (f.tone) p.set('tone', f.tone);
  if (f.max) p.set('max', String(f.max));
  if (f.inStock) p.set('inStock', '1');
  if (f.sort !== 'featured') p.set('sort', f.sort);
  if (f.page > 1) p.set('page', String(f.page));
  const qs = p.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

/** Same filters with changes, back on page 1 (any filter change restarts paging). */
export function withFilters(f: ShopFilters, change: Partial<ShopFilters>): ShopFilters {
  return { ...f, page: 1, ...change };
}

export function toggleStyle(f: ShopFilters, style: string): ShopFilters {
  const has = f.styles.includes(style);
  return withFilters(f, {
    styles: has ? f.styles.filter((s) => s !== style) : [...f.styles, style],
  });
}

/** The API query for one page of results. */
export function apiProductsQuery(
  f: ShopFilters,
  scope: { category?: string; collection?: string; q?: string },
  page: number,
): string {
  const p = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE), sort: f.sort });
  if (scope.category) p.set('category', scope.category);
  if (scope.collection) p.set('collection', scope.collection);
  if (scope.q) p.set('q', scope.q);
  for (const s of f.styles) p.append('anyTag', s);
  if (f.tone) p.append('tag', f.tone);
  if (f.max) p.set('max', String(f.max));
  if (f.inStock) p.set('inStock', 'true');
  return p.toString();
}

export function activeFilterCount(f: ShopFilters): number {
  return f.styles.length + (f.tone ? 1 : 0) + (f.max ? 1 : 0) + (f.inStock ? 1 : 0);
}

export const PRICE_BANDS = [29_900, 49_900, 99_900] as const;

export const SORT_OPTIONS: { value: CatalogSort; label: string }[] = [
  { value: 'featured', label: 'featured' },
  { value: 'newest', label: 'newest' },
  { value: 'price_asc', label: 'price: low to high' },
  { value: 'price_desc', label: 'price: high to low' },
  { value: 'top_rated', label: 'top rated' },
];

/** Tone swatches (tags) from the canvas filter. */
export const TONES = [
  { tag: 'gold', hex: '#C9A96E' },
  { tag: 'silver', hex: '#D9D4CC' },
  { tag: 'rose gold', hex: '#E0B8A8' },
  { tag: 'pearl', hex: '#FBF4EA' },
  { tag: 'pink', hex: '#F2A7B5' },
] as const;

/** Style tags offered per category (only those with products are shown). */
export const STYLE_TAGS: Record<string, string[]> = {
  jewellery: [
    'earrings',
    'huggies',
    'hoops',
    'studs',
    'drops',
    'jhumkis',
    'cuffs',
    'necklaces',
    'bracelets',
  ],
  handbags: ['shoulder bags', 'crochet', 'mini', 'potli'],
  watches: ['rose gold', 'blush'],
  tumblers: ['personalised', 'glass'],
  'bag-charms': ['bag charms', 'keychains'],
  hair: ['claw clips', 'hair clips', 'scrunchies', 'bows'],
  beauty: ['lip & cheek', 'perfume', 'self-care'],
  hampers: ['hampers', 'bouquets', 'bundle', 'teddy', 'chocolate'],
};

/** Tags that describe a look rather than a product type; used for /shop and search. */
export const GENERAL_STYLES = [
  'earrings',
  'bags',
  'tumblers',
  'claw clips',
  'personalised',
  'coquette',
  'pearl',
  'heart',
];

export const CATEGORY_INTROS: Record<string, string> = {
  jewellery: 'Huggies, hoops, studs and jhumkis, from everyday to festive.',
  handbags: 'Crochet, pearl and potli bags, for brunch to sangeet.',
  watches: 'Petite dials in rose gold and blush.',
  tumblers: 'Her name, her colour, her coffee order.',
  'bag-charms': 'Little things for her bag and keys.',
  hair: 'Claw clips, bows and scrunchies in soft shades.',
  beauty: 'Lip oils and mini perfumes for her bag.',
  hampers: 'Bouquets, teddies and ready-made boxes, wrapped in blush.',
};

export interface StylingTip {
  eyebrow: string;
  plain: string;
  script: string;
  sub: string;
  href: string;
  cta: string;
}

/** The editorial tile inside the grid (PLP.html "styling tip"). */
export const STYLING_TIPS: Record<string, StylingTip> = {
  jewellery: {
    eyebrow: 'styling tip',
    plain: 'stack a huggie, a stud &',
    script: 'a cuff',
    sub: 'the ear party, sorted',
    href: '/shop/jewellery?style=earrings',
    cta: 'shop the stack',
  },
  hair: {
    eyebrow: 'styling tip',
    plain: 'one bow, one clip,',
    script: 'done',
    sub: 'a two-minute coquette updo',
    href: '/shop/hair?style=bows',
    cta: 'shop bows',
  },
};

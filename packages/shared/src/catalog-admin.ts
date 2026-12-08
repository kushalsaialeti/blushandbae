/**
 * Catalogue management (content studio, Phase 4): sub-categories and their icons, rule-based
 * collections with show windows, hand-picked related products, the completeness score, bulk
 * actions, quick edits, and the CSV format for exporting and importing prices and stock.
 *
 * Prices and stock live on variants only; nothing here adds another place to keep them.
 */
import { z } from 'zod';
import { PRODUCT_STATUSES } from './domain';

const id = z.uuid({ message: 'Invalid id.' });
const paise = z.number().int().min(0).max(100_000_000_00);

// ---------- categories ----------

/** Icons a category can show (lucide names; the web maps each to its component). */
export const CATEGORY_ICONS = [
  'sparkles',
  'gem',
  'heart',
  'gift',
  'flower',
  'star',
  'crown',
  'ribbon',
  'shirt',
  'watch',
  'glasses',
  'palette',
  'scissors',
  'package',
  'baby',
  'cake',
  'flame',
  'leaf',
] as const;
export type CategoryIcon = (typeof CATEGORY_ICONS)[number];

/** Categories nest one level: a sub-category's parent is always a top-level category. */
export const MAX_CATEGORY_DEPTH = 2;

export const categoryOrderSchema = z.object({
  /** Every category id, in the new order (siblings keep their relative order). */
  ids: z.array(id).min(1).max(500),
});

// ---------- products ----------

export const PRODUCT_RELATION_KINDS = ['related', 'complete_set'] as const;
export type ProductRelationKind = (typeof PRODUCT_RELATION_KINDS)[number];

export const PRODUCT_RELATION_LABELS: Readonly<Record<ProductRelationKind, string>> = {
  related: 'you may also like',
  complete_set: 'complete the set',
};

/** Hand-picked products per slot; empty = the shop picks them automatically. */
export const productRelationsSchema = z
  .object({
    related: z.array(id).max(8, { message: 'Pick at most 8.' }).default([]),
    complete_set: z.array(id).max(2, { message: 'Pick at most 2.' }).default([]),
  })
  .default({ related: [], complete_set: [] });
export type ProductRelations = z.infer<typeof productRelationsSchema>;

export const productSpecSchema = z.object({
  label: z.string().trim().min(1, { message: 'Name this detail.' }).max(40),
  value: z.string().trim().min(1, { message: 'Fill in this detail.' }).max(200),
});
export type ProductSpec = z.infer<typeof productSpecSchema>;

export const ADMIN_PRODUCT_SORTS = [
  'name',
  'updated',
  'newest',
  'price_asc',
  'price_desc',
  'stock',
] as const;
export type AdminProductSort = (typeof ADMIN_PRODUCT_SORTS)[number];

export const ADMIN_PRODUCT_SORT_LABELS: Readonly<Record<AdminProductSort, string>> = {
  name: 'name',
  updated: 'recently changed',
  newest: 'newest',
  price_asc: 'price, low to high',
  price_desc: 'price, high to low',
  stock: 'stock, lowest first',
};

export const STOCK_FILTERS = ['in', 'low', 'out'] as const;
export type StockFilter = (typeof STOCK_FILTERS)[number];

/** Change a product's status and its variants' price, MRP and stock from the list. */
export const productQuickEditSchema = z
  .object({
    status: z.enum(PRODUCT_STATUSES).optional(),
    variants: z
      .array(
        z
          .object({
            id,
            price: paise.refine((v) => v > 0, { message: 'Price must be above ₹0.' }),
            mrp: paise,
            stock: z.number().int().min(0).max(100_000),
          })
          .refine((v) => v.mrp >= v.price, {
            message: 'MRP must be at or above the price.',
            path: ['mrp'],
          }),
      )
      .max(30)
      .optional(),
  })
  .strict();
export type ProductQuickEdit = z.infer<typeof productQuickEditSchema>;

// ---------- completeness ----------

export const COMPLETENESS_CHECKS = [
  'photo',
  'photoText',
  'description',
  'shortDescription',
  'seo',
  'stock',
] as const;
export type CompletenessCheck = (typeof COMPLETENESS_CHECKS)[number];

export const COMPLETENESS_LABELS: Readonly<Record<CompletenessCheck, string>> = {
  photo: 'at least one photo',
  photoText: 'every photo described (media library)',
  description: 'a description of 40 characters or more',
  shortDescription: 'a short description',
  seo: 'a search title and description',
  stock: 'an active option in stock',
};

export const DESCRIPTION_MIN = 40;

export interface CompletenessInput {
  images: readonly string[];
  /** How many of the photos have a description in the media library. */
  describedPhotos: number;
  description: string;
  shortDescription: string;
  seoTitle: string | null;
  seoDescription: string | null;
  /** Active variants with stock. */
  inStockVariants: number;
}

export interface Completeness {
  /** 0–100. */
  score: number;
  missing: CompletenessCheck[];
}

/** How ready a product is for the shop (computed, never stored). */
export function productCompleteness(p: CompletenessInput): Completeness {
  const ok: Record<CompletenessCheck, boolean> = {
    photo: p.images.length > 0,
    photoText: p.images.length > 0 && p.describedPhotos >= p.images.length,
    description: p.description.trim().length >= DESCRIPTION_MIN,
    shortDescription: p.shortDescription.trim().length > 0,
    seo: Boolean(p.seoTitle && p.seoDescription),
    stock: p.inStockVariants > 0,
  };
  const missing = COMPLETENESS_CHECKS.filter((c) => !ok[c]);
  return {
    score: Math.round(
      ((COMPLETENESS_CHECKS.length - missing.length) / COMPLETENESS_CHECKS.length) * 100,
    ),
    missing,
  };
}

// ---------- collections ----------

export const COLLECTION_KINDS = ['manual', 'rule'] as const;
export type CollectionKind = (typeof COLLECTION_KINDS)[number];

export const COLLECTION_RULE_SORTS = ['featured', 'newest', 'price_asc', 'price_desc'] as const;
export type CollectionRuleSort = (typeof COLLECTION_RULE_SORTS)[number];

/** Products a rule collection holds: all conditions set must match (tags: any of them). */
export const collectionRulesSchema = z
  .object({
    categoryIds: z.array(id).max(20).default([]),
    tags: z.array(z.string().trim().toLowerCase().min(1).max(40)).max(20).default([]),
    minPrice: paise.nullable().default(null),
    maxPrice: paise.nullable().default(null),
    inStockOnly: z.boolean().default(false),
    /** Only products added on or after this day (YYYY-MM-DD). */
    addedAfter: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Use a date like 2026-12-01.' })
      .nullable()
      .default(null),
    sort: z.enum(COLLECTION_RULE_SORTS).default('featured'),
    limit: z.number().int().min(1).max(200).default(48),
  })
  .refine((r) => r.minPrice === null || r.maxPrice === null || r.minPrice <= r.maxPrice, {
    message: 'The lowest price must be at or below the highest.',
    path: ['maxPrice'],
  })
  .refine(
    (r) =>
      r.categoryIds.length > 0 ||
      r.tags.length > 0 ||
      r.minPrice !== null ||
      r.maxPrice !== null ||
      r.addedAfter !== null,
    {
      message: 'Add at least one condition (a category, a tag, a price or a date).',
      path: ['tags'],
    },
  );
export type CollectionRules = z.infer<typeof collectionRulesSchema>;

/** Whether a collection is showing at `now` (no dates = always). */
export function inWindow(
  w: { startsAt: string | Date | null; endsAt: string | Date | null },
  now: Date,
): boolean {
  const t = now.getTime();
  if (w.startsAt !== null && new Date(w.startsAt).getTime() > t) return false;
  if (w.endsAt !== null && new Date(w.endsAt).getTime() <= t) return false;
  return true;
}

// ---------- bulk actions ----------

export const BULK_ACTIONS = [
  'publish',
  'draft',
  'archive',
  'unarchive',
  'feature',
  'unfeature',
  'add-tag',
  'remove-tag',
  'set-category',
  'add-to-collection',
] as const;
export type BulkAction = (typeof BULK_ACTIONS)[number];

export const BULK_ACTION_LABELS: Readonly<Record<BulkAction, string>> = {
  publish: 'make live',
  draft: 'move to drafts',
  archive: 'archive',
  unarchive: 'bring back from the archive (as drafts)',
  feature: 'mark as featured',
  unfeature: 'remove featured',
  'add-tag': 'add a tag',
  'remove-tag': 'remove a tag',
  'set-category': 'move to a category',
  'add-to-collection': 'add to a collection',
};

/** Actions that need a value: a tag, a category id or a collection id. */
export const BULK_ACTION_VALUE: Partial<Record<BulkAction, 'tag' | 'category' | 'collection'>> = {
  'add-tag': 'tag',
  'remove-tag': 'tag',
  'set-category': 'category',
  'add-to-collection': 'collection',
};

export const bulkActionSchema = z
  .object({
    ids: z.array(id).min(1, { message: 'Pick at least one product.' }).max(200),
    action: z.enum(BULK_ACTIONS),
    value: z.string().trim().toLowerCase().max(40).optional(),
    /** Preview only: say what would happen, change nothing. */
    dryRun: z.boolean().default(true),
  })
  .superRefine((b, ctx) => {
    const kind = BULK_ACTION_VALUE[b.action];
    if (!kind) return;
    if (!b.value) {
      ctx.addIssue({ code: 'custom', path: ['value'], message: `Pick a ${kind}.` });
      return;
    }
    if (kind !== 'tag' && !id.safeParse(b.value).success) {
      ctx.addIssue({ code: 'custom', path: ['value'], message: `Pick a ${kind}.` });
    }
  });
export type BulkActionInput = z.infer<typeof bulkActionSchema>;

export interface BulkOutcome {
  id: string;
  name: string;
  /** 'change' = will change (or changed), 'same' = already like that, 'refused' = can't. */
  result: 'change' | 'same' | 'refused';
  reason?: string;
}

export interface BulkResult {
  applied: boolean;
  outcomes: BulkOutcome[];
}

// ---------- CSV ----------

/** Columns of the products CSV, one row per option (variant). */
export const PRODUCT_CSV_COLUMNS = [
  'sku',
  'product',
  'option',
  'status',
  'category',
  'price',
  'mrp',
  'stock',
  'active',
] as const;

/** Columns the import reads; the rest are there to tell rows apart. */
export const PRODUCT_CSV_IMPORTED = ['price', 'mrp', 'stock', 'active'] as const;

/** Paise → "1234.50" (no symbol or commas, so spreadsheets read it as a number). */
export function rupeesText(p: number): string {
  return (p / 100).toFixed(2);
}

/** "1,234.5" / "₹1234" → paise; null if it isn't an amount. */
export function paiseFromRupees(text: string): number | null {
  const clean = text.replace(/[₹,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const [whole = '0', frac = ''] = clean.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}

function csvCell(v: string): string {
  // Cells starting with = + - @ are prefixed so spreadsheets don't run them as formulas.
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: readonly (readonly string[])[]): string {
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** RFC 4180 CSV (quoted cells, doubled quotes, CRLF or LF). Blank lines are skipped. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let i = 0; i < src.length; i++) {
    const c = src.charAt(i);
    if (quoted) {
      if (c === '"') {
        if (src.charAt(i + 1) === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
      continue;
    }
    if (c === '"' && cell === '') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src.charAt(i + 1) === '\n') i++;
      row.push(cell);
      if (row.some((x) => x.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== '')) rows.push(row);
  return rows;
}

export const productImportSchema = z.object({
  csv: z.string().min(1, { message: 'Choose a CSV file.' }).max(2_000_000, {
    message: 'That file is too big (2 MB at most).',
  }),
  /** false = check and preview only. */
  commit: z.boolean().default(false),
});

export interface ImportRowChange {
  line: number;
  sku: string;
  product: string;
  option: string;
  changes: { field: (typeof PRODUCT_CSV_IMPORTED)[number]; from: string; to: string }[];
}

export interface ImportResult {
  applied: boolean;
  rows: number;
  changed: ImportRowChange[];
  unchanged: number;
  errors: { line: number; message: string }[];
}

/**
 * Gifting Studio (section 5.4): box setup, box items, ready bundles and the gift finder.
 * Money is integer paise.
 */
import type { ProductSummary } from './catalog';
import type { Paise } from './money';
import type { SavingTier } from './schemas';

/** Item categories in the builder, in chip order (products.gift_item_category). */
export const GIFT_ITEM_CATEGORIES = [
  'jewellery',
  'tumblers',
  'charms',
  'hair',
  'self-care',
  'treats',
] as const;
export type GiftItemCategory = (typeof GIFT_ITEM_CATEGORIES)[number];

export interface GiftBoxOption {
  id: string;
  name: string;
  capacity: number;
  price: Paise;
  image: string | null;
}

export interface GiftWrapOption {
  id: string;
  name: string;
  hex: string;
  price: Paise;
}

/** One pickable item: a box-eligible product's in-stock variant. */
export interface GiftItem {
  variantId: string;
  productId: string;
  slug: string;
  name: string;
  /** "default" when the product has a single variant. */
  variantName: string;
  price: Paise;
  image: string | null;
  category: string;
  stock: number;
}

export interface GiftingConfig {
  boxes: GiftBoxOption[];
  wraps: GiftWrapOption[];
  /** Saving on the items inside a built box (e.g. 8% at 4+, 12% at 6+). */
  tiers: SavingTier[];
  items: GiftItem[];
}

export interface BundleView {
  product: ProductSummary;
  occasions: string[];
  inside: string;
}

export interface BundlesResponse {
  bundles: BundleView[];
  /** Every occasion with at least one bundle, for the chips. */
  occasions: string[];
}

// ---------- gift finder ----------

export const FINDER_OCCASIONS = [
  'birthday',
  'bestie day',
  'just because',
  'anniversary',
  'festive',
  'congrats',
] as const;
export const FINDER_VIBES = [
  'coquette',
  'clean girl',
  'desi glam',
  'cosy homebody',
  'college cutie',
  'old money',
] as const;
export const FINDER_BUDGETS = ['under_999', '1000_2000', 'over_2000'] as const;
export type FinderOccasion = (typeof FINDER_OCCASIONS)[number];
export type FinderVibe = (typeof FINDER_VIBES)[number];
export type FinderBudget = (typeof FINDER_BUDGETS)[number];

export const FINDER_BUDGET_LABELS: Readonly<Record<FinderBudget, string>> = {
  under_999: 'under ₹999',
  '1000_2000': '₹1,000–2,000',
  over_2000: '₹2,000+',
};

export interface FinderResponse {
  /** Items that fit together in one box, within the budget (box included). */
  picks: GiftItem[];
  /** The box the picks fit in, for "put these in a box". */
  boxId: string | null;
  total: Paise;
}

/**
 * Catalogue response shapes shared by the API (producer) and the web app (consumer).
 * All money is integer paise.
 */
import type { SectionInstance } from './sections';
import type { CategoryIcon, ProductSpec } from './catalog-admin';
import type { CodReason } from './pricing';
import type { Paise } from './money';
import type { PersonalisationFont } from './domain';

export interface PersonalisationConfig {
  label: string;
  maxLength: number;
  fonts: PersonalisationFont[];
}

export interface CategorySummary {
  id: string;
  slug: string;
  name: string;
  heroImage: string | null;
  /** Active products in the category (and its sub-categories, for a top-level one). */
  productCount: number;
  /** The top-level category this one sits under; null = top level. */
  parentId: string | null;
  icon: CategoryIcon | null;
  description: string;
}

export interface CollectionSummary {
  id: string;
  slug: string;
  title: string;
  story: string;
  heroImage: string | null;
  productCount: number;
}

export interface Swatch {
  name: string;
  hex: string;
}

/** What a product card needs. */
export interface ProductSummary {
  id: string;
  slug: string;
  name: string;
  /** Lowest active variant price. */
  price: Paise;
  /** MRP of that same variant. */
  mrp: Paise;
  badge: string | null;
  images: string[];
  rating: { average: number; count: number } | null;
  /** Units left across active variants (0 = sold out). */
  stockLeft: number;
  swatches: Swatch[];
  categorySlug: string;
  tags: string[];
  isNew: boolean;
  /** The variant quick-add uses; null when the shopper must choose (several variants or personalisation). */
  quickAddVariantId: string | null;
}

export interface VariantDetail {
  id: string;
  name: string;
  sku: string;
  price: Paise;
  mrp: Paise;
  stock: number;
  swatchHex: string | null;
  imageIndex: number | null;
}

export interface ProductDetail extends ProductSummary {
  description: string;
  shortDescription: string;
  details: string;
  /** Set only for products made by another brand. */
  brand: string | null;
  specs: ProductSpec[];
  /** Each photo's description from the media library ('' = none), in photo order. */
  imageAlts: string[];
  category: { slug: string; name: string };
  personalisation: PersonalisationConfig | null;
  isBoxEligible: boolean;
  /** Cloudinary video links, shown after the photos. */
  videos: string[];
  seoTitle: string | null;
  seoDescription: string | null;
  variants: VariantDetail[];
  related: ProductSummary[];
  /** "Complete the set": matching items, shown with a combined price. */
  completeTheSet: ProductSummary[];
}

export interface Paged<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
}

export interface CollectionDetail extends CollectionSummary {
  products: ProductSummary[];
  /** Sections between the heading and the products (visible ones only). */
  landing: SectionInstance[];
}

export interface HomeData {
  categories: CategorySummary[];
  newArrivals: ProductSummary[];
  under499: ProductSummary[];
  bestsellers: ProductSummary[];
  hampers: ProductSummary[];
  /** Gift picks and hampers for the "gifts she'll love" tab. */
  gifts: ProductSummary[];
  collections: CollectionSummary[];
}

export interface SearchSuggestionsResponse {
  products: { slug: string; name: string; price: Paise; image: string | null }[];
  categories: { slug: string; name: string }[];
}

export interface DeliveryCheckResponse {
  pincode: string;
  /** Inclusive delivery window in days from dispatch. */
  etaDays: { min: number; max: number };
  /** ISO dates (YYYY-MM-DD, India time) for the earliest and latest delivery. */
  etaDates: { from: string; to: string };
  cod:
    | { available: true; fee: Paise; message: string }
    | { available: false; reason: CodReason; message: string };
}

/** Variant + product info used to hydrate the bag from stored variant IDs. */
export interface BagVariant {
  variantId: string;
  productId: string;
  productSlug: string;
  productName: string;
  variantName: string;
  price: Paise;
  mrp: Paise;
  stock: number;
  image: string | null;
  isActive: boolean;
  personalisation: PersonalisationConfig | null;
}

/** Badge shown on cards: personalised items say "customise", otherwise new / bestseller tags. */
export function productBadge(input: {
  hasPersonalisation: boolean;
  isNew: boolean;
  isFeatured: boolean;
  tags: readonly string[];
}): string | null {
  if (input.hasPersonalisation) return 'customise';
  if (input.isNew) return 'new';
  if (input.tags.includes('gift pick')) return 'gift pick';
  if (input.isFeatured || input.tags.includes('bestseller')) return 'bestseller';
  return null;
}

/** Product listing with tag counts for the filter sidebar (counts ignore the tag filter itself). */
export interface ProductListResponse extends Paged<ProductSummary> {
  facets: { tags: Record<string, number> };
}

/** The public subset of checkout settings the storefront shows (announcement bar, PDP, bag). */
export interface StorefrontSettings {
  freeShippingThreshold: Paise;
  shippingFee: Paise;
  prepaidDiscount: Paise;
  giftWrapFee: Paise;
  codEnabled: boolean;
  codFee: Paise;
  /** COD order-value limits (compared with the amount to collect, fee included). */
  codMinOrder: Paise;
  codMaxOrder: Paise;
  /** False: a shopper with no delivered order must prepay. */
  codFirstOrderAllowed: boolean;
  /** True: anyone with a returned (RTO) COD order must prepay. */
  codBlockAfterRto: boolean;
  /** True when COD is limited to (or blocked on) some pincodes. */
  codPincodesLimited: boolean;
  onlinePaymentsEnabled: boolean;
  /** The active first-order coupon (e.g. HELLOBAE), if there is one. */
  welcomeOffer: { code: string; discount: Paise } | null;
}

/** An approved review shown as a testimonial on a page section (first name only). */
export interface Testimonial {
  id: string;
  rating: number;
  title: string;
  body: string;
  author: string;
  product: { name: string; slug: string };
}

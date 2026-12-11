/**
 * Admin panel response shapes (section 3, /admin; section 10). Money is integer paise.
 */
import type { CollectionLanding } from './sections';
import type {
  CouponType,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Permission,
  ProductStatus,
  Role,
  UserStatus,
} from './domain';
import type { Paise } from './money';
import type { OrderView } from './checkout';
import type { PersonalisationConfig } from './catalog';
import type {
  CategoryIcon,
  CollectionKind,
  CollectionRules,
  Completeness,
  ProductRelations,
  ProductSpec,
} from './catalog-admin';
import type { ContentKey } from './content';
import type { FocalPoint, MediaFolder, MediaKind } from './media';

export interface AdminMe {
  id: string;
  email: string;
  name: string;
  role: Role;
  /** Effective permissions (the super admin has all of them). */
  permissions: Permission[];
}

export interface AdminOrderRow {
  id: string;
  number: string;
  createdAt: string;
  customerName: string;
  phone: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  total: Paise;
  itemCount: number;
}

/**
 * Products that need a look, as product-list filters (the dashboard links straight to them):
 * live products that are sold out or running low, and unarchived ones without photos or a
 * description.
 */
export const PRODUCT_ATTENTION = [
  'out-of-stock',
  'low-stock',
  'no-photos',
  'no-description',
] as const;
export type ProductAttention = (typeof PRODUCT_ATTENTION)[number];

export const PRODUCT_ATTENTION_LABELS: Readonly<Record<ProductAttention, string>> = {
  'out-of-stock': 'live but sold out',
  'low-stock': 'running low',
  'no-photos': 'no photos',
  'no-description': 'no description',
};

export interface AdminDashboardContentBlock {
  key: ContentKey;
  /** The last draft save or publish, whichever is newer. */
  updatedAt: string | null;
  updatedBy: string | null;
  hasUnpublishedChanges: boolean;
  /** Someone asked for this draft to be reviewed (and nobody has answered yet). */
  inReview: boolean;
  /** The next waiting scheduled publish. */
  nextScheduledAt: string | null;
  /** A scheduled publish failed. */
  scheduleFailed: boolean;
  /** The storefront didn't refresh after the last publish. */
  refreshFailed: boolean;
}

export interface AdminDashboard {
  today: { orders: number; revenue: Paise };
  toPack: number;
  toShip: number;
  codToCollect: { orders: number; amount: Paise };
  lowStock: { productId: string; productName: string; variantName: string; stock: number }[];
  /** Latest orders with customer names and phones: null without the orders permission. */
  latest: AdminOrderRow[] | null;
  /** Catalogue health: null without the products permission. */
  catalog: {
    active: number;
    draft: number;
    archived: number;
    attention: Record<ProductAttention, number>;
  } | null;
  /** Reviews waiting for moderation: null without the reviews permission. */
  pendingReviews: number | null;
  /** Website content blocks, most recently changed first: null without the content permission. */
  content: AdminDashboardContentBlock[] | null;
  /** Online payments needing a look: null without the orders permission. */
  payments: AdminDashboardPayments | null;
  /** Stock across the shop and its latest movements: null without the products permission. */
  inventory: AdminDashboardInventory | null;
}

export interface AdminDashboardPayments {
  /** Online payments received today (India time) and their total. */
  paidToday: { orders: number; amount: Paise };
  /** Failed payment attempts today. */
  failedToday: number;
  /** Paid orders that were cancelled (e.g. paid after expiry, stock gone): refund in Razorpay. */
  needsRefund: { id: string; number: string; total: Paise; refunded: Paise }[];
}

/** Why stock changed (stock_movements.reason). */
export const STOCK_REASONS = [
  'order',
  'order_cancelled',
  'order_expired',
  'payment_revived',
  'returned',
  'admin',
] as const;
export type StockReason = (typeof STOCK_REASONS)[number];

export const STOCK_REASON_LABELS: Readonly<Record<StockReason, string>> = {
  order: 'ordered',
  order_cancelled: 'order cancelled',
  order_expired: 'unpaid order expired',
  payment_revived: 'late payment',
  returned: 'returned to origin',
  admin: 'edited in admin',
};

export interface StockMovementView {
  at: string;
  productId: string;
  productName: string;
  variantName: string;
  delta: number;
  stockAfter: number;
  reason: StockReason;
  orderNumber: string | null;
}

export interface AdminDashboardInventory {
  /** Active options of live products with no stock. */
  outOfStock: number;
  /** Active options of live products at or below LOW_STOCK_THRESHOLD (and above 0). */
  lowStock: number;
  /** Units held by unpaid online orders (they return if the payment doesn't come). */
  reservedUnpaid: number;
  /** Units ordered today (India time), paid or cash on delivery. */
  soldToday: number;
  movements: StockMovementView[];
}

/** One step in an order's payment log (payment_transactions). */
export interface AdminPaymentLogEntry {
  at: string;
  kind: string;
  source: string;
  amount: Paise | null;
  method: string | null;
  gatewayPaymentId: string | null;
  note: string | null;
}

export interface AdminOrderEvent {
  type: string;
  note: string | null;
  actor: string | null;
  at: string;
}

export interface AdminOrderDetail {
  id: string;
  view: OrderView;
  customer: { name: string; email: string; phone: string; userId: string | null };
  gatewayOrderId: string | null;
  gatewayPaymentId: string | null;
  /** Refunded so far (from Razorpay's refund webhooks). */
  amountRefunded: Paise;
  /** Paid but cancelled and not fully refunded. */
  needsRefund: boolean;
  /** Every payment step, oldest first. */
  paymentLog: AdminPaymentLogEntry[];
  events: AdminOrderEvent[];
  /** Statuses this order can move to now (section 11.3). */
  nextStatuses: OrderStatus[];
}

export interface AdminProductRow {
  id: string;
  name: string;
  slug: string;
  status: ProductStatus;
  categoryName: string;
  image: string | null;
  minPrice: Paise;
  stock: number;
  variantCount: number;
  lowStock: boolean;
  tags: string[];
  updatedAt: string;
  /** 0–100 (see productCompleteness). */
  completeness: number;
}

export interface AdminVariant {
  id: string;
  name: string;
  sku: string;
  price: Paise;
  mrp: Paise;
  stock: number;
  swatchHex: string | null;
  imageIndex: number | null;
  isActive: boolean;
  sort: number;
}

export interface AdminProduct {
  id: string;
  name: string;
  slug: string;
  description: string;
  details: string;
  categoryId: string;
  tags: string[];
  images: string[];
  videos: string[];
  status: ProductStatus;
  isNew: boolean;
  isFeatured: boolean;
  isBoxEligible: boolean;
  giftItemCategory: string | null;
  personalisation: PersonalisationConfig | null;
  seoTitle: string | null;
  seoDescription: string | null;
  /** Ready-bundle details (Gifting Studio); null = not a bundle. */
  bundle: { occasions: string[]; inside: string } | null;
  variants: AdminVariant[];
  shortDescription: string;
  brand: string | null;
  specs: ProductSpec[];
  relations: ProductRelations;
  /** Names of the hand-picked products, by id (for showing the picks). */
  relationNames: Record<string, string>;
  createdAt: string;
  updatedAt: string;
  completeness: Completeness;
}

export interface AdminCategory {
  id: string;
  name: string;
  slug: string;
  sort: number;
  isVisible: boolean;
  heroImage: string | null;
  productCount: number;
  parentId: string | null;
  icon: CategoryIcon | null;
  description: string;
}

export interface AdminCollection {
  id: string;
  title: string;
  slug: string;
  story: string;
  heroImage: string | null;
  sort: number;
  isVisible: boolean;
  productIds: string[];
  kind: CollectionKind;
  rules: CollectionRules | null;
  startsAt: string | null;
  endsAt: string | null;
  /** Live products it shows now (rule collections: what the rules match). */
  productCount: number;
  /** Whether it's showing right now (visible and inside its dates). */
  showing: boolean;
  /** Sections on its landing page (saved = live, like every catalogue edit). */
  landing: CollectionLanding;
}

export interface AdminCoupon {
  id: string;
  code: string;
  type: CouponType;
  value: number;
  maxDiscount: Paise | null;
  minOrder: Paise;
  maxUses: number | null;
  usedCount: number;
  maxUsesPerCustomer: number | null;
  firstOrderOnly: boolean;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
}

export interface AdminCustomer {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  createdAt: string;
  orders: number;
  rtoCount: number;
  amountPaid: Paise;
  codBlocked: boolean;
}

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: UserStatus;
  permissions: Permission[];
  lastLoginAt: string | null;
  createdAt: string;
}

export interface TeamResponse {
  admins: TeamMember[];
  limit: number;
  active: number;
  slotsLeft: number;
}

export interface AuditEntry {
  id: string;
  actorEmail: string;
  action: string;
  entity: string;
  entityId: string | null;
  data: Record<string, unknown> | null;
  createdAt: string;
}

/** Everything the browser needs for a signed Cloudinary upload. */
export interface MediaSignature {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  /** Cloudinary's upload endpoint: image/upload or video/upload. */
  resourceType: 'image' | 'video';
  /** Comma-separated formats the signature allows ("jpg,png,webp,…"). */
  allowedFormats: string;
}

// ---------- media library ----------

/** One file in the media library. */
export interface AdminMediaAsset {
  id: string;
  /** The link fields store (with `#fp=x,y` when a focal point is set). */
  url: string;
  publicId: string;
  kind: MediaKind;
  folder: MediaFolder;
  name: string;
  alt: string;
  tags: string[];
  focal: FocalPoint | null;
  format: string | null;
  bytes: number | null;
  width: number | null;
  height: number | null;
  /** 'upload' = registered after an upload; 'found' = already in use when the library saw it. */
  source: 'upload' | 'found';
  uploadedBy: string | null;
  createdAt: string;
  deletedAt: string | null;
  /** How many places use it now. */
  uses: number;
}

export const MEDIA_USE_AREAS = [
  'product',
  'category',
  'collection',
  'gift-box',
  'content',
] as const;
export type MediaUseArea = (typeof MEDIA_USE_AREAS)[number];

/** A place that shows the file. */
export interface MediaUse {
  area: MediaUseArea;
  id: string;
  label: string;
  /** e.g. "live", "draft", "on the shop and in the draft". */
  detail: string;
  /** The admin page to edit it. */
  href: string;
}

export interface AdminMediaList {
  items: AdminMediaAsset[];
  page: number;
  limit: number;
  total: number;
  tags: string[];
}

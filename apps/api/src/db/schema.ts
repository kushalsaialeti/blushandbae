/**
 * Database schema (section 9). All IDs are UUIDs, all money is integer paise, all timestamps are
 * timestamptz. Migrations are generated with `pnpm db:generate` and committed in apps/api/drizzle.
 */
import {
  COUPON_TYPES,
  ORDER_NUMBER_START,
  ORDER_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PRODUCT_STATUSES,
  REVIEW_STATUSES,
  ROLES,
  USER_STATUSES,
  type AuthSettings,
  type CheckoutSettings,
  DEFAULT_AUTH_SETTINGS,
  type Permission,
  type StockReason,
  type PersonalisationConfig,
  type PersonalisationFont,
  type CategoryIcon,
  type CollectionKind,
  type CollectionRules,
  type MediaFolder,
  type MediaKind,
  type ProductRelationKind,
  type ProductSpec,
  type RefreshState,
  type ReviewState,
  type RevisionSource,
  type ScheduleStatus,
} from '@bb/shared';
import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  pgEnum,
  pgSequence,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// ---------- shared column helpers ----------

const id = () => uuid('id').primaryKey().defaultRandom();
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
/** Integer paise. */
const money = (name: string) => integer(name).notNull();

const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });

// ---------- enums ----------

export const roleEnum = pgEnum('role', ROLES);
export const userStatusEnum = pgEnum('user_status', USER_STATUSES);
export const productStatusEnum = pgEnum('product_status', PRODUCT_STATUSES);
export const orderStatusEnum = pgEnum('order_status', ORDER_STATUSES);
export const paymentMethodEnum = pgEnum('payment_method', PAYMENT_METHODS);
export const paymentStatusEnum = pgEnum('payment_status', PAYMENT_STATUSES);
export const couponTypeEnum = pgEnum('coupon_type', COUPON_TYPES);
export const reviewStatusEnum = pgEnum('review_status', REVIEW_STATUSES);

export const orderNumberSeq = pgSequence('order_number_seq', { startWith: ORDER_NUMBER_START });

// ---------- people ----------

export const users = pgTable(
  'users',
  {
    id: id(),
    email: text('email').notNull(),
    phone: text('phone'),
    name: text('name').notNull(),
    /** Null for accounts made with Google or a phone code (no password to sign in with). */
    passwordHash: text('password_hash'),
    /** Google's stable account id ("sub"), once the shopper has signed in with Google. */
    googleSub: text('google_sub'),
    /** Set when the email is proven: Google sign-in or a password reset link. */
    emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
    /** Set when the phone is proven with a one-time code: only then can it sign in. */
    phoneVerifiedAt: timestamp('phone_verified_at', { withTimezone: true }),
    role: roleEnum('role').notNull().default('customer'),
    status: userStatusEnum('status').notNull().default('active'),
    permissions: jsonb('permissions').$type<Permission[]>().notNull().default([]),
    codBlocked: boolean('cod_blocked').notNull().default(false),
    tokenVersion: integer('token_version').notNull().default(0),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('users_email_unique').on(t.email),
    index('users_phone_idx').on(t.phone),
    uniqueIndex('users_google_sub_unique').on(t.googleSub),
    // A verified number signs in to exactly one account.
    uniqueIndex('users_verified_phone_unique')
      .on(t.phone)
      .where(sql`${t.phoneVerifiedAt} is not null`),
    check('users_email_lowercase', sql`${t.email} = lower(${t.email})`),
    // Exactly one super admin can ever exist.
    uniqueIndex('users_one_super_admin')
      .on(t.role)
      .where(sql`${t.role} = 'super_admin'`),
  ],
);

export const addresses = pgTable(
  'addresses',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    phone: text('phone').notNull(),
    line1: text('line1').notNull(),
    line2: text('line2'),
    city: text('city').notNull(),
    state: text('state').notNull(),
    pincode: text('pincode').notNull(),
    isDefault: boolean('is_default').notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index('addresses_user_idx').on(t.userId),
    // At most one default address per user.
    uniqueIndex('addresses_one_default')
      .on(t.userId)
      .where(sql`${t.isDefault}`),
  ],
);

export const passwordResets = pgTable(
  'password_resets',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('password_resets_token_unique').on(t.tokenHash)],
);

/**
 * One-time sign-in codes sent to a phone (WhatsApp or the console in development). Only a keyed
 * hash of the code is stored. `purpose` login signs in or up; verify adds a number to a signed-in
 * account (user_id).
 */
export const otpCodes = pgTable(
  'otp_codes',
  {
    id: id(),
    phone: text('phone').notNull(),
    purpose: text('purpose').$type<'login' | 'verify'>().notNull(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    codeHash: text('code_hash').notNull(),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index('otp_codes_phone_idx').on(t.phone, t.purpose),
    index('otp_codes_expires_idx').on(t.expiresAt),
  ],
);

/**
 * One row per signed-in device (customer or admin). The refresh token names its session and the
 * current token id (jti): signing out revokes the row, and a refresh token presented after it was
 * rotated (a stolen copy) revokes the whole session.
 */
export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    audience: text('audience').$type<'customer' | 'admin'>().notNull(),
    /** sha256 of the current refresh token id. */
    refreshJti: text('refresh_jti').notNull(),
    /** sha256 of the previous refresh token id, accepted briefly (two tabs refreshing at once). */
    previousJti: text('previous_jti'),
    rotatedAt: timestamp('rotated_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index('sessions_user_idx').on(t.userId), index('sessions_expires_idx').on(t.expiresAt)],
);

/**
 * Rate-limit counters shared by every API instance and kept across restarts. Keys are a limiter
 * name plus an IP or a sha256 of an email (never the email itself).
 */
export const rateLimits = pgTable(
  'rate_limits',
  {
    key: text('key').primaryKey(),
    hits: integer('hits').notNull(),
    resetAt: timestamp('reset_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('rate_limits_reset_idx').on(t.resetAt)],
);

// ---------- catalogue ----------

export const categories = pgTable(
  'categories',
  {
    id: id(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    sort: integer('sort').notNull().default(0),
    isVisible: boolean('is_visible').notNull().default(true),
    heroImage: text('hero_image'),
    /** The top-level category this one sits under (one level deep; checked by the API). */
    parentId: uuid('parent_id').references((): AnyPgColumn => categories.id, {
      onDelete: 'restrict',
    }),
    icon: text('icon').$type<CategoryIcon>(),
    description: text('description').notNull().default(''),
  },
  (t) => [
    uniqueIndex('categories_slug_unique').on(t.slug),
    index('categories_parent_idx').on(t.parentId),
    check('categories_not_own_parent', sql`${t.parentId} is null or ${t.parentId} <> ${t.id}`),
  ],
);

export const collections = pgTable(
  'collections',
  {
    id: id(),
    title: text('title').notNull(),
    slug: text('slug').notNull(),
    story: text('story').notNull().default(''),
    heroImage: text('hero_image'),
    sort: integer('sort').notNull().default(0),
    isVisible: boolean('is_visible').notNull().default(true),
    /** manual = collection_products in order; rule = whatever `rules` match. */
    kind: text('kind').$type<CollectionKind>().notNull().default('manual'),
    rules: jsonb('rules').$type<CollectionRules | null>(),
    /** Shown only from / until these times (null = no limit), checked on every read. */
    startsAt: timestamp('starts_at', { withTimezone: true }),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    /** Landing page sections (the same registry as the home page); read with readLanding. */
    landing: jsonb('landing').$type<unknown>().notNull().default({ sections: [] }),
  },
  (t) => [
    uniqueIndex('collections_slug_unique').on(t.slug),
    check('collections_kind_valid', sql`${t.kind} in ('manual', 'rule')`),
    check(
      'collections_window_valid',
      sql`${t.startsAt} is null or ${t.endsAt} is null or ${t.endsAt} > ${t.startsAt}`,
    ),
  ],
);

export const products = pgTable(
  'products',
  {
    id: id(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    description: text('description').notNull().default(''),
    shortDescription: text('short_description').notNull().default(''),
    details: text('details').notNull().default(''),
    brand: text('brand'),
    specs: jsonb('specs').$type<ProductSpec[]>().notNull().default([]),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    tags: text('tags')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    images: text('images')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Cloudinary video links (…/video/upload/…), shown after the photos. */
    videos: text('videos')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    status: productStatusEnum('status').notNull().default('draft'),
    isNew: boolean('is_new').notNull().default(false),
    isFeatured: boolean('is_featured').notNull().default(false),
    isBoxEligible: boolean('is_box_eligible').notNull().default(false),
    giftItemCategory: text('gift_item_category'),
    personalisation: jsonb('personalisation').$type<PersonalisationConfig | null>(),
    /** Optional search-result title and description; the name and description otherwise. */
    seoTitle: text('seo_title'),
    seoDescription: text('seo_description'),
    ratingAvg: real('rating_avg').notNull().default(0),
    ratingCount: integer('rating_count').notNull().default(0),
    /** Name + tags + category, kept up to date by the app; feeds the full-text index. */
    searchText: text('search_text').notNull().default(''),
    searchVector: tsvector('search_vector').generatedAlwaysAs(
      sql`to_tsvector('simple', search_text)`,
    ),
    createdAt: createdAt(),
    /** Every admin write sets it (the list sorts by it). */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('products_slug_unique').on(t.slug),
    index('products_updated_idx').on(t.updatedAt),
    index('products_category_idx').on(t.categoryId),
    index('products_status_idx').on(t.status),
    index('products_search_idx').using('gin', t.searchVector),
  ],
);

export const variants = pgTable(
  'variants',
  {
    id: id(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    sku: text('sku').notNull(),
    price: money('price'),
    mrp: money('mrp'),
    stock: integer('stock').notNull().default(0),
    swatchHex: text('swatch_hex'),
    imageIndex: integer('image_index'),
    /** Removed variants are deactivated, never deleted (orders reference them). */
    isActive: boolean('is_active').notNull().default(true),
    sort: integer('sort').notNull().default(0),
  },
  (t) => [
    uniqueIndex('variants_sku_unique').on(t.sku),
    index('variants_product_idx').on(t.productId),
    check('variants_stock_nonnegative', sql`${t.stock} >= 0`),
    check('variants_price_positive', sql`${t.price} > 0`),
    check('variants_mrp_gte_price', sql`${t.mrp} >= ${t.price}`),
  ],
);

export const collectionProducts = pgTable(
  'collection_products',
  {
    collectionId: uuid('collection_id')
      .notNull()
      .references(() => collections.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    sort: integer('sort').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.collectionId, t.productId] })],
);

/** Hand-picked products for a product page's slots; none = the shop picks automatically. */
export const productRelations = pgTable(
  'product_relations',
  {
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    relatedId: uuid('related_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<ProductRelationKind>().notNull(),
    sort: integer('sort').notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.kind, t.relatedId] }),
    index('product_relations_related_idx').on(t.relatedId),
    check('product_relations_kind_valid', sql`${t.kind} in ('related', 'complete_set')`),
    check('product_relations_not_self', sql`${t.productId} <> ${t.relatedId}`),
  ],
);

export const wishlistItems = pgTable(
  'wishlist_items',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.productId] })],
);

// ---------- gifting ----------

export const giftBoxes = pgTable('gift_boxes', {
  id: id(),
  name: text('name').notNull(),
  capacity: integer('capacity').notNull(),
  price: money('price'),
  image: text('image'),
  sort: integer('sort').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
});

export const giftWraps = pgTable('gift_wraps', {
  id: id(),
  name: text('name').notNull(),
  hex: text('hex').notNull(),
  price: money('price').default(0),
  isActive: boolean('is_active').notNull().default(true),
});

/** Ready-made bundles are normal products (stock and checkout just work) plus this metadata. */
export const bundles = pgTable(
  'bundles',
  {
    id: id(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    occasions: text('occasions')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    inside: text('inside').notNull(),
  },
  (t) => [uniqueIndex('bundles_product_unique').on(t.productId)],
);

// ---------- checkout settings & coupons ----------

export const settings = pgTable(
  'settings',
  {
    id: integer('id').primaryKey().default(1),
    checkout: jsonb('checkout').$type<CheckoutSettings>().notNull(),
    /** Customer sign-in methods the owner has switched on. */
    auth: jsonb('auth').$type<AuthSettings>().notNull().default(DEFAULT_AUTH_SETTINGS),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [check('settings_singleton', sql`${t.id} = 1`)],
);

export const coupons = pgTable(
  'coupons',
  {
    id: id(),
    code: text('code').notNull(),
    type: couponTypeEnum('type').notNull(),
    /** Paise for flat coupons, whole percent for percent coupons. */
    value: integer('value').notNull(),
    maxDiscount: integer('max_discount'),
    minOrder: money('min_order').default(0),
    maxUses: integer('max_uses'),
    /** Uses allowed per shopper (matched by account, email or phone); null = no limit. */
    maxUsesPerCustomer: integer('max_uses_per_customer'),
    usedCount: integer('used_count').notNull().default(0),
    firstOrderOnly: boolean('first_order_only').notNull().default(false),
    startsAt: timestamp('starts_at', { withTimezone: true }),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('coupons_code_unique').on(t.code),
    check('coupons_code_uppercase', sql`${t.code} = upper(${t.code})`),
  ],
);

// ---------- orders ----------

export interface ShippingAddressSnapshot {
  name: string;
  phone: string;
  line1: string;
  line2?: string | undefined;
  city: string;
  state: string;
  pincode: string;
}

export interface PersonalisationSnapshot {
  text: string;
  font: PersonalisationFont;
}

export const orders = pgTable(
  'orders',
  {
    id: id(),
    number: text('number').notNull(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    customerName: text('customer_name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').notNull(),
    shippingAddress: jsonb('shipping_address').$type<ShippingAddressSnapshot>().notNull(),
    status: orderStatusEnum('status').notNull(),
    paymentMethod: paymentMethodEnum('payment_method').notNull(),
    paymentStatus: paymentStatusEnum('payment_status').notNull().default('pending'),
    subtotal: money('subtotal'),
    couponCode: text('coupon_code'),
    couponDiscount: money('coupon_discount').default(0),
    shippingFee: money('shipping_fee').default(0),
    giftWrapFee: money('gift_wrap_fee').default(0),
    giftNote: text('gift_note'),
    prepaidDiscount: money('prepaid_discount').default(0),
    codFee: money('cod_fee').default(0),
    total: money('total'),
    gatewayOrderId: text('gateway_order_id'),
    gatewayPaymentId: text('gateway_payment_id'),
    /** Refunded so far, from Razorpay's refund webhooks (paise). */
    amountRefunded: money('amount_refunded').default(0),
    courier: text('courier'),
    awb: text('awb'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('orders_number_unique').on(t.number),
    index('orders_user_idx').on(t.userId),
    index('orders_phone_idx').on(t.phone),
    index('orders_status_idx').on(t.status),
    uniqueIndex('orders_gateway_order_unique').on(t.gatewayOrderId),
    index('orders_gateway_payment_idx').on(t.gatewayPaymentId),
    check('orders_total_nonnegative', sql`${t.total} >= 0`),
  ],
);

export const giftBoxLines = pgTable(
  'gift_box_lines',
  {
    id: id(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    boxId: uuid('box_id').references(() => giftBoxes.id, { onDelete: 'set null' }),
    boxName: text('box_name').notNull(),
    boxPrice: money('box_price'),
    wrapName: text('wrap_name').notNull(),
    /** The ribbon's price at the time (part of the box line). */
    wrapPrice: money('wrap_price').default(0),
    noteTo: text('note_to').notNull().default(''),
    noteFrom: text('note_from').notNull().default(''),
    noteMessage: text('note_message').notNull().default(''),
    hidePrices: boolean('hide_prices').notNull().default(true),
    bundleSaving: money('bundle_saving').default(0),
  },
  (t) => [index('gift_box_lines_order_idx').on(t.orderId)],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: id(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => variants.id, { onDelete: 'restrict' }),
    productName: text('product_name').notNull(),
    variantName: text('variant_name').notNull(),
    sku: text('sku').notNull(),
    image: text('image'),
    unitPrice: money('unit_price'),
    quantity: integer('quantity').notNull(),
    personalisation: jsonb('personalisation').$type<PersonalisationSnapshot | null>(),
    giftBoxLineId: uuid('gift_box_line_id').references(() => giftBoxLines.id, {
      onDelete: 'cascade',
    }),
  },
  (t) => [
    index('order_items_order_idx').on(t.orderId),
    check('order_items_quantity_positive', sql`${t.quantity} > 0`),
  ],
);

export const orderEvents = pgTable(
  'order_events',
  {
    id: id(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    note: text('note'),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [index('order_events_order_idx').on(t.orderId)],
);

export const paymentEvents = pgTable(
  'payment_events',
  {
    id: id(),
    eventId: text('event_id').notNull(),
    type: text('type').notNull(),
    payload: jsonb('payload').$type<unknown>().notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('payment_events_event_unique').on(t.eventId)],
);

/**
 * The payment log: one row per step of every online payment (gateway order created, signature
 * checked, captured, failed, refunded, flagged), from the browser's verify call, the webhook, the
 * expiry sweep's reconciliation or the API itself. No card or personal data: ids, amounts and the
 * gateway's error text only.
 */
export const paymentTransactions = pgTable(
  'payment_transactions',
  {
    id: id(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    provider: text('provider').$type<'razorpay' | 'mock'>().notNull(),
    kind: text('kind').notNull(),
    source: text('source')
      .$type<'api' | 'verify' | 'webhook' | 'reconcile' | 'browser'>()
      .notNull(),
    gatewayOrderId: text('gateway_order_id'),
    gatewayPaymentId: text('gateway_payment_id'),
    amount: integer('amount'),
    currency: text('currency'),
    method: text('method'),
    note: text('note'),
    createdAt: createdAt(),
  },
  (t) => [
    index('payment_transactions_order_idx').on(t.orderId, t.createdAt),
    index('payment_transactions_kind_idx').on(t.kind, t.createdAt),
  ],
);

/**
 * Every change to a variant's stock, written by a database trigger so no code path can skip it.
 * The reason and order come from `bb.stock_reason` / `bb.stock_order` set for the transaction
 * (services/stock.ts); anything else is an admin edit.
 */
export const stockMovements = pgTable(
  'stock_movements',
  {
    id: id(),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => variants.id, { onDelete: 'cascade' }),
    delta: integer('delta').notNull(),
    stockAfter: integer('stock_after').notNull(),
    reason: text('reason').$type<StockReason>().notNull(),
    orderNumber: text('order_number'),
    createdAt: createdAt(),
  },
  (t) => [
    index('stock_movements_created_idx').on(t.createdAt),
    index('stock_movements_variant_idx').on(t.variantId),
  ],
);

// ---------- reviews, audit, newsletter ----------

export const reviews = pgTable(
  'reviews',
  {
    id: id(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    orderItemId: uuid('order_item_id').references(() => orderItems.id, { onDelete: 'set null' }),
    rating: integer('rating').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    photos: text('photos')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    status: reviewStatusEnum('status').notNull().default('pending'),
    reply: text('reply'),
    createdAt: createdAt(),
  },
  (t) => [
    index('reviews_product_idx').on(t.productId),
    // One review per order item.
    uniqueIndex('reviews_order_item_unique').on(t.orderItemId),
    check('reviews_rating_range', sql`${t.rating} between 1 and 5`),
  ],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: id(),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    actorEmail: text('actor_email').notNull(),
    action: text('action').notNull(),
    entity: text('entity').notNull(),
    entityId: text('entity_id'),
    data: jsonb('data').$type<Record<string, unknown>>(),
    ip: text('ip'),
    createdAt: createdAt(),
  },
  (t) => [index('audit_logs_created_idx').on(t.createdAt)],
);

export const newsletterSignups = pgTable(
  'newsletter_signups',
  {
    id: id(),
    phone: text('phone').notNull(),
    source: text('source').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('newsletter_phone_unique').on(t.phone)],
);

// ---------- website content (content studio) ----------

/**
 * Content studio documents: one per editable block. The draft is the working copy (never served
 * publicly); `published_revision_id` points at what the shop shows. `draft_rev` goes up on every
 * draft write, and a write must name the revision it started from (no lost updates).
 */
export const cmsDocuments = pgTable(
  'cms_documents',
  {
    id: id(),
    key: text('key').notNull(),
    schemaVersion: integer('schema_version').notNull(),
    draft: jsonb('draft').$type<unknown>().notNull(),
    draftRev: integer('draft_rev').notNull().default(1),
    draftUpdatedAt: timestamp('draft_updated_at', { withTimezone: true }).notNull().defaultNow(),
    draftUpdatedBy: uuid('draft_updated_by').references(() => users.id, { onDelete: 'set null' }),
    draftUpdatedByEmail: text('draft_updated_by_email'),
    publishedRevisionId: uuid('published_revision_id').references(
      (): AnyPgColumn => cmsRevisions.id,
      { onDelete: 'restrict' },
    ),
    /** An open review request on the draft, or the answer to one (Phase 7). */
    reviewState: text('review_state').$type<ReviewState>(),
    reviewNote: text('review_note').notNull().default(''),
    reviewAt: timestamp('review_at', { withTimezone: true }),
    reviewBy: uuid('review_by').references(() => users.id, { onDelete: 'set null' }),
    reviewByEmail: text('review_by_email'),
    /** The storefront refresh after the last publish: pending, done or failed (with why). */
    refreshState: text('refresh_state').$type<RefreshState>(),
    refreshError: text('refresh_error'),
    refreshAt: timestamp('refresh_at', { withTimezone: true }),
    refreshAttempts: integer('refresh_attempts').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('cms_documents_key_unique').on(t.key),
    check('cms_documents_draft_rev_positive', sql`${t.draftRev} >= 1`),
    check(
      'cms_documents_review_state_valid',
      sql`${t.reviewState} is null or ${t.reviewState} in ('in_review', 'changes_requested')`,
    ),
    check(
      'cms_documents_refresh_state_valid',
      sql`${t.refreshState} is null or ${t.refreshState} in ('pending', 'done', 'failed')`,
    ),
  ],
);

/** Immutable published revisions, numbered per document from 1. Never updated or deleted. */
export const cmsRevisions = pgTable(
  'cms_revisions',
  {
    id: id(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => cmsDocuments.id, { onDelete: 'restrict' }),
    number: integer('number').notNull(),
    schemaVersion: integer('schema_version').notNull(),
    data: jsonb('data').$type<unknown>().notNull(),
    summary: text('summary').notNull().default(''),
    source: text('source').$type<RevisionSource>().notNull(),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    actorEmail: text('actor_email'),
    /** The publish request's id: a replayed request finds its revision instead of making another. */
    idempotencyKey: text('idempotency_key'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('cms_revisions_document_number_unique').on(t.documentId, t.number),
    uniqueIndex('cms_revisions_idempotency_unique').on(t.idempotencyKey),
    check('cms_revisions_number_positive', sql`${t.number} >= 1`),
    check('cms_revisions_source_valid', sql`${t.source} in ('publish', 'migration', 'schedule')`),
  ],
);

/**
 * "Publish this at that time" (Phase 7). The draft is copied in when the publish is scheduled, so
 * later edits don't change what goes live. Due rows are claimed with FOR UPDATE SKIP LOCKED by
 * the sweeper (every minute, plus the cron wake-up), so a publish runs once even with several API
 * instances; until it runs, public reads already serve a due schedule (read-time window).
 */
export const cmsSchedules = pgTable(
  'cms_schedules',
  {
    id: id(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => cmsDocuments.id, { onDelete: 'restrict' }),
    data: jsonb('data').$type<unknown>().notNull(),
    schemaVersion: integer('schema_version').notNull(),
    summary: text('summary').notNull().default(''),
    runAt: timestamp('run_at', { withTimezone: true }).notNull(),
    status: text('status').$type<ScheduleStatus>().notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    /** The revision it made (null until done, and when the shop already showed it). */
    revisionId: uuid('revision_id').references(() => cmsRevisions.id, { onDelete: 'restrict' }),
    idempotencyKey: text('idempotency_key').notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdByEmail: text('created_by_email'),
    createdAt: createdAt(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    finishedByEmail: text('finished_by_email'),
  },
  (t) => [
    uniqueIndex('cms_schedules_idempotency_unique').on(t.idempotencyKey),
    index('cms_schedules_due_idx').on(t.status, t.runAt),
    index('cms_schedules_document_idx').on(t.documentId),
    check(
      'cms_schedules_status_valid',
      sql`${t.status} in ('pending', 'done', 'failed', 'cancelled')`,
    ),
    check('cms_schedules_attempts_valid', sql`${t.attempts} >= 0`),
  ],
);

// ---------- media library ----------

/**
 * Every photo and video the shop uses or has uploaded. Fields across the shop still store the
 * link itself (so nothing on the storefront changes); this table adds the name, description,
 * tags and focal point, and powers search. Where a file is used is worked out from those fields
 * when asked, so it can never go out of date. Deleting only hides a file (it stays on
 * Cloudinary, so old published revisions keep working) and is refused while it's in use.
 */
export const mediaAssets = pgTable(
  'media_assets',
  {
    id: id(),
    /** The Cloudinary link without any `#fp=` focal point. */
    url: text('url').notNull(),
    publicId: text('public_id').notNull(),
    kind: text('kind').$type<MediaKind>().notNull(),
    folder: text('folder').$type<MediaFolder>().notNull(),
    name: text('name').notNull().default(''),
    alt: text('alt').notNull().default(''),
    tags: text('tags')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    focalX: integer('focal_x'),
    focalY: integer('focal_y'),
    format: text('format'),
    bytes: integer('bytes'),
    width: integer('width'),
    height: integer('height'),
    source: text('source').$type<'upload' | 'found'>().notNull(),
    uploadedBy: uuid('uploaded_by').references(() => users.id, { onDelete: 'set null' }),
    uploadedByEmail: text('uploaded_by_email'),
    replacedById: uuid('replaced_by_id').references((): AnyPgColumn => mediaAssets.id, {
      onDelete: 'set null',
    }),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('media_assets_url_unique').on(t.url),
    index('media_assets_public_id_idx').on(t.publicId),
    index('media_assets_created_idx').on(t.createdAt),
    check('media_assets_kind_valid', sql`${t.kind} in ('image', 'video')`),
    check('media_assets_source_valid', sql`${t.source} in ('upload', 'found')`),
    check(
      'media_assets_folder_valid',
      sql`${t.folder} in ('products', 'categories', 'collections', 'gift-boxes', 'content', 'library')`,
    ),
    check(
      'media_assets_focal_valid',
      sql`(${t.focalX} is null and ${t.focalY} is null) or (${t.focalX} between 0 and 100 and ${t.focalY} between 0 and 100)`,
    ),
  ],
);

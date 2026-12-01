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
  type CheckoutSettings,
  type Permission,
  type PersonalisationConfig,
  type PersonalisationFont,
} from '@bb/shared';
import { sql } from 'drizzle-orm';
import {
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
    passwordHash: text('password_hash').notNull(),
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
  },
  (t) => [uniqueIndex('categories_slug_unique').on(t.slug)],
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
  },
  (t) => [uniqueIndex('collections_slug_unique').on(t.slug)],
);

export const products = pgTable(
  'products',
  {
    id: id(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    description: text('description').notNull().default(''),
    details: text('details').notNull().default(''),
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
  },
  (t) => [
    uniqueIndex('products_slug_unique').on(t.slug),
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

// ---------- website content (CMS) ----------

/** One row per content block (packages/shared/src/content.ts); a missing row = the defaults. */
export const siteContent = pgTable('site_content', {
  key: text('key').primaryKey(),
  data: jsonb('data').$type<unknown>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
});

/** Every saved version of a block, so a change can be undone (the newest 20 are kept). */
export const siteContentVersions = pgTable(
  'site_content_versions',
  {
    id: id(),
    key: text('key').notNull(),
    data: jsonb('data').$type<unknown>().notNull(),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    actorEmail: text('actor_email'),
    createdAt: createdAt(),
  },
  (t) => [index('site_content_versions_key_idx').on(t.key, t.createdAt)],
);

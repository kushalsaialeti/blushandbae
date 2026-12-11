/**
 * Every request body is validated with one of these schemas, in the API and in the web forms
 * (React Hook Form + zodResolver). Money fields are integer paise; the admin RupeeField converts.
 */
import { z } from 'zod';
import { OTP_LENGTH } from './auth';
import { FINDER_BUDGETS, FINDER_OCCASIONS, FINDER_VIBES } from './gifting';
import {
  COD_PINCODE_MODES,
  COUPON_TYPES,
  ORDER_NUMBER_PATTERN,
  ORDER_STATUSES,
  PAYMENT_METHODS,
  PERMISSIONS,
  PERMISSION_LABELS,
  PERSONALISATION_FONTS,
  PRODUCT_STATUSES,
  REVIEW_STATUSES,
  missingBasePermission,
} from './domain';
import {
  CATEGORY_ICONS,
  COLLECTION_KINDS,
  collectionRulesSchema,
  productRelationsSchema,
  productSpecSchema,
} from './catalog-admin';
import { isCloudinaryVideoUrl, MEDIA_FOLDERS, MEDIA_KINDS, MEDIA_LIMITS } from './media';

// ---------- primitives ----------

export const idSchema = z.uuid({ message: 'Invalid id.' });

/** Integer paise, never negative. */
export const paiseSchema = z
  .number({ message: 'Enter an amount.' })
  .int({ message: 'Amounts are whole paise.' })
  .nonnegative({ message: 'Amount cannot be negative.' })
  .max(100_000_000_00, { message: 'Amount is too large.' });

export const emailSchema = z
  .string({ message: 'Enter your email.' })
  .trim()
  .toLowerCase()
  .pipe(z.email({ message: 'Enter a valid email address.' }).max(254));

export const passwordSchema = z
  .string({ message: 'Enter a password.' })
  .min(8, { message: 'Use at least 8 characters.' })
  .max(72, { message: 'Use at most 72 characters.' });

/**
 * Indian mobile number. Accepts "+91 98765 43210", "098765-43210", "9876543210"
 * and normalises to the 10-digit form.
 */
export const phoneSchema = z
  .string({ message: 'Enter your mobile number.' })
  .transform((v) => v.replace(/[\s()-]/g, '').replace(/^(?:\+91|91(?=\d{10}$)|0(?=\d{10}$))/, ''))
  .pipe(z.string().regex(/^[6-9]\d{9}$/, { message: 'Enter a valid 10-digit mobile number.' }));

export const pincodeSchema = z
  .string({ message: 'Enter a pincode.' })
  .trim()
  .regex(/^[1-9]\d{5}$/, { message: 'Enter a 6-digit pincode.' });

export const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { message: 'Use lowercase letters, numbers and dashes.' });

export const couponCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .pipe(
    z
      .string()
      .min(3, { message: 'Coupon codes have at least 3 characters.' })
      .max(24)
      .regex(/^[A-Z0-9_-]+$/, { message: 'Letters, numbers, dashes and underscores only.' }),
  );

export const orderNumberSchema = z
  .string()
  .trim()
  .toUpperCase()
  .pipe(z.string().regex(ORDER_NUMBER_PATTERN, { message: 'Enter a valid order number.' }));

const nameSchema = z
  .string({ message: 'Enter a name.' })
  .trim()
  .min(2, { message: 'Enter a name.' })
  .max(80);

const imageUrlSchema = z.url({ protocol: /^https$/ }).max(500);
const videoUrlSchema = z
  .url({ protocol: /^https$/ })
  .max(500)
  .refine(isCloudinaryVideoUrl, { message: 'Upload the video, or paste a Cloudinary video link.' });

// ---------- paging & catalogue queries ----------

export const pagingSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(24),
});

export const CATALOG_SORTS = [
  'featured',
  'newest',
  'price_asc',
  'price_desc',
  'top_rated',
] as const;
export type CatalogSort = (typeof CATALOG_SORTS)[number];

/** GET /catalog/products. min/max are paise. */
export const catalogQuerySchema = pagingSchema
  .extend({
    category: slugSchema.optional(),
    collection: slugSchema.optional(),
    q: z.string().trim().max(80).optional(),
    min: z.coerce.number().int().nonnegative().optional(),
    max: z.coerce.number().int().nonnegative().optional(),
    /** Every listed tag must match (AND), e.g. a tone. */
    tag: z
      .union([z.string().trim().max(40), z.array(z.string().trim().max(40)).max(10)])
      .optional(),
    /** At least one listed tag must match (OR), e.g. several styles. */
    anyTag: z
      .union([z.string().trim().max(40), z.array(z.string().trim().max(40)).max(20)])
      .optional(),
    inStock: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    sort: z.enum(CATALOG_SORTS).default('featured'),
  })
  .refine((q) => q.min === undefined || q.max === undefined || q.min <= q.max, {
    message: 'Minimum price must be below the maximum.',
    path: ['min'],
  });

/** `?ids=a,b,c`: up to 50 distinct IDs (bag hydration, wishlist cards). */
export const idListQuerySchema = z.object({
  ids: z
    .string()
    .max(2000)
    .transform((s) => [
      ...new Set(
        s
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
      ),
    ])
    .pipe(z.array(idSchema).min(1).max(50)),
});

export const searchSuggestQuerySchema = z.object({ q: z.string().trim().min(2).max(80) });

export const deliveryCheckQuerySchema = z.object({
  pincode: pincodeSchema,
  value: z.coerce.number().int().nonnegative().optional(),
});

// ---------- customer auth & account ----------

export const registerSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
  phone: phoneSchema.optional(),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, { message: 'Enter your password.' }).max(72),
});

export const forgotPasswordSchema = z.object({ email: emailSchema });

// ---------- sign-in methods (owner switch) and phone one-time codes ----------

export const authSettingsSchema = z
  .object({
    emailPassword: z.boolean(),
    google: z.boolean(),
    phoneOtp: z.boolean(),
  })
  .refine((s) => s.emailPassword || s.google || s.phoneOtp, {
    message: 'Keep at least one way to sign in switched on.',
    path: ['google'],
  });

export const otpCodeSchema = z
  .string({ message: 'Enter the code we sent you.' })
  .transform((v) => v.replace(/\s/g, ''))
  .pipe(
    z.string().regex(new RegExp(`^\\d{${OTP_LENGTH}}$`), {
      message: `Enter the ${OTP_LENGTH}-digit code.`,
    }),
  );

/** POST /auth/otp/request and /me/phone/otp */
export const otpRequestSchema = z.object({ phone: phoneSchema });

/** POST /auth/otp/verify and /me/phone/verify */
export const otpVerifySchema = z.object({ phone: phoneSchema, code: otpCodeSchema });

/** POST /auth/otp/complete: a verified number with no account yet. */
export const phoneSignupSchema = z.object({ name: nameSchema, email: emailSchema });

/** `?next=` on /auth/google/start: a same-site path only. */
export const googleStartQuerySchema = z.object({
  next: z
    .string()
    .max(500)
    .optional()
    .transform((v) =>
      v && v.startsWith('/') && !v.startsWith('//') && !v.includes('\\') ? v : '/account',
    ),
});

/** Google's answer on /auth/google/callback. */
export const googleCallbackQuerySchema = z.object({
  code: z.string().min(1).max(2000).optional(),
  state: z.string().min(1).max(200).optional(),
  error: z.string().max(200).optional(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(32).max(200),
  password: passwordSchema,
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, { message: 'Enter your current password.' }).max(72),
    newPassword: passwordSchema,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: 'Choose a password you have not used here.',
    path: ['newPassword'],
  });

export const profileSchema = z.object({
  name: nameSchema,
  phone: phoneSchema.optional(),
});

export const addressSchema = z.object({
  name: nameSchema,
  phone: phoneSchema,
  line1: z.string().trim().min(3, { message: 'Enter house, street and area.' }).max(160),
  line2: z.string().trim().max(160).optional(),
  city: z.string().trim().min(2, { message: 'Enter a city.' }).max(80),
  state: z.string().trim().min(2, { message: 'Enter a state.' }).max(80),
  pincode: pincodeSchema,
  isDefault: z.boolean().default(false),
});

export const wishlistItemSchema = z.object({ productId: idSchema });

/** On sign-in: the guest wishlist from this device, merged into the account's. */
export const wishlistMergeSchema = z.object({
  productIds: z.array(idSchema).max(200).default([]),
});

// ---------- bag, gift boxes, checkout ----------

export const personalisationSchema = z.object({
  text: z.string().trim().min(1, { message: 'Add the name to print.' }).max(40),
  font: z.enum(PERSONALISATION_FONTS),
});

export const MAX_LINE_QUANTITY = 10;

export const cartItemSchema = z.object({
  variantId: idSchema,
  quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY),
  personalisation: personalisationSchema.optional(),
});

export const giftBoxInputSchema = z.object({
  boxId: idSchema,
  wrapId: idSchema,
  itemVariantIds: z.array(idSchema).min(1, { message: 'Add at least one item.' }).max(20),
  noteTo: z.string().trim().max(40).default(''),
  noteFrom: z.string().trim().max(40).default(''),
  noteMessage: z
    .string()
    .trim()
    .max(160, { message: 'Notes are up to 160 characters.' })
    .default(''),
  hidePrices: z.boolean().default(true),
});

export const quoteRequestSchema = z
  .object({
    items: z.array(cartItemSchema).max(50).default([]),
    giftBoxes: z.array(giftBoxInputSchema).max(5).default([]),
    couponCode: couponCodeSchema.optional(),
    pincode: pincodeSchema.optional(),
    phone: phoneSchema.optional(),
    /** With the phone, matches the shopper's earlier orders for coupon rules. */
    email: emailSchema.optional(),
    paymentMethod: z.enum(PAYMENT_METHODS).default('online'),
    giftWrap: z.boolean().default(false),
  })
  .refine((q) => q.items.length > 0 || q.giftBoxes.length > 0, {
    message: 'Your bag is empty.',
    path: ['items'],
  });

export const contactSchema = z.object({
  name: nameSchema,
  phone: phoneSchema,
  email: emailSchema,
});

export const shippingAddressSchema = addressSchema.omit({ isDefault: true });

export const createOrderSchema = z
  .object({
    items: z.array(cartItemSchema).max(50).default([]),
    giftBoxes: z.array(giftBoxInputSchema).max(5).default([]),
    couponCode: couponCodeSchema.optional(),
    paymentMethod: z.enum(PAYMENT_METHODS),
    giftWrap: z.boolean().default(false),
    giftNote: z.string().trim().max(160).optional(),
    contact: contactSchema,
    shippingAddress: shippingAddressSchema,
    saveAddress: z.boolean().default(false),
    /**
     * The total the shopper was shown. If the server's total differs (a price or setting changed),
     * the order is refused with the new quote instead of charging a surprise amount.
     */
    expectedTotal: paiseSchema.optional(),
  })
  .refine((o) => o.items.length > 0 || o.giftBoxes.length > 0, {
    message: 'Your bag is empty.',
    path: ['items'],
  });

export const verifyPaymentSchema = z.object({
  orderNumber: orderNumberSchema,
  gatewayOrderId: z.string().trim().min(1).max(100),
  gatewayPaymentId: z.string().trim().min(1).max(100),
  signature: z
    .string()
    .trim()
    .regex(/^[a-f0-9]{64}$/, { message: 'Invalid signature.' }),
});

/** Mock provider only: what the test payment sheet sends instead of Razorpay. */
export const mockPaySchema = z.object({
  gatewayOrderId: z.string().trim().min(1).max(100),
  outcome: z.enum(['success', 'failure']),
});

/** `?t=<order access token>` on GET /orders/:number and POST /orders/:number/pay. */
export const orderAccessQuerySchema = z.object({ t: z.string().min(20).max(1000).optional() });

export const paymentFailedSchema = z.object({
  orderNumber: orderNumberSchema,
  reason: z.string().trim().max(300).optional(),
});

export const trackOrderSchema = z.object({
  number: orderNumberSchema,
  phone: phoneSchema,
});

export const newsletterSchema = z.object({
  phone: phoneSchema,
  consent: z.literal(true, { message: 'Tick the box to agree to WhatsApp messages.' }),
  source: z.string().trim().max(40).default('home'),
});

export const reviewSchema = z.object({
  orderItemId: idSchema,
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().min(2, { message: 'Add a short title.' }).max(80),
  body: z.string().trim().min(10, { message: 'Tell us a little more (10+ characters).' }).max(1000),
  photos: z.array(imageUrlSchema).max(4).default([]),
});

export const giftFinderSchema = z.object({
  occasion: z.enum(FINDER_OCCASIONS, { message: 'Pick an occasion.' }),
  vibe: z.enum(FINDER_VIBES, { message: 'Pick her vibe.' }),
  budget: z.enum(FINDER_BUDGETS, { message: 'Pick a budget.' }),
});

// ---------- admin: checkout settings (section 11.1) ----------

/** "110001" matches exactly; "110*" matches every pincode starting with 110. */
export const pincodePatternSchema = z
  .string()
  .trim()
  .regex(/^(?:[1-9]\d{5}|[1-9]\d{0,4}\*)$/, {
    message: 'Use a 6-digit pincode or a prefix ending in * (e.g. 110*).',
  });

export const savingTierSchema = z.object({
  minItems: z.number().int().min(2).max(20),
  percent: z.number().int().min(1).max(50),
});

export const checkoutSettingsSchema = z
  .object({
    onlinePaymentsEnabled: z.boolean(),
    codEnabled: z.boolean(),
    codMinOrder: paiseSchema,
    codMaxOrder: paiseSchema,
    codFee: paiseSchema,
    codPincodeMode: z.enum(COD_PINCODE_MODES),
    codPincodes: z.array(pincodePatternSchema).max(2000),
    codFirstOrderAllowed: z.boolean(),
    codBlockAfterRto: z.boolean(),
    prepaidDiscount: paiseSchema,
    shippingFee: paiseSchema,
    freeShippingThreshold: paiseSchema,
    giftWrapFee: paiseSchema,
    giftBoxSavingTiers: z.array(savingTierSchema).max(5),
    paymentWindowMinutes: z.number().int().min(5).max(180),
  })
  .refine((s) => s.onlinePaymentsEnabled || s.codEnabled, {
    message: 'At least one payment method must stay on.',
    path: ['onlinePaymentsEnabled'],
  })
  .refine((s) => s.codMinOrder <= s.codMaxOrder, {
    message: 'The COD minimum must be at or below the maximum.',
    path: ['codMinOrder'],
  })
  .refine(
    (s) =>
      new Set(s.giftBoxSavingTiers.map((t) => t.minItems)).size === s.giftBoxSavingTiers.length,
    { message: 'Each saving tier needs a different item count.', path: ['giftBoxSavingTiers'] },
  );

export type CheckoutSettings = z.infer<typeof checkoutSettingsSchema>;
export type SavingTier = z.infer<typeof savingTierSchema>;

// ---------- admin: coupons, team, customers, orders ----------

export const couponFormSchema = z
  .object({
    code: couponCodeSchema,
    type: z.enum(COUPON_TYPES),
    /** Paise for flat coupons; a whole percent (1–90) for percent coupons. */
    value: z.number().int().positive(),
    maxDiscount: paiseSchema.nullable().default(null),
    minOrder: paiseSchema.default(0),
    maxUses: z.number().int().positive().nullable().default(null),
    /** Uses per shopper (matched by account, email or phone); null = no limit. */
    maxUsesPerCustomer: z.number().int().positive().nullable().default(null),
    firstOrderOnly: z.boolean().default(false),
    startsAt: z.coerce.date().nullable().default(null),
    endsAt: z.coerce.date().nullable().default(null),
    isActive: z.boolean().default(true),
  })
  .refine((c) => c.type === 'flat' || c.value <= 90, {
    message: 'Percent coupons go up to 90%.',
    path: ['value'],
  })
  .refine((c) => !c.startsAt || !c.endsAt || c.startsAt < c.endsAt, {
    message: 'The end date must be after the start date.',
    path: ['endsAt'],
  });

/** Admin passwords guard every order and customer: longer than a shopper's. */
export const staffPasswordSchema = z
  .string({ message: 'Enter a password.' })
  .min(12, { message: 'Use at least 12 characters.' })
  .max(72, { message: 'Use at most 72 characters.' });

const permissionsSchema = z
  .array(z.enum(PERMISSIONS))
  .min(1, { message: 'Tick at least one area.' })
  .superRefine((list, ctx) => {
    const gap = missingBasePermission(list);
    if (gap) {
      ctx.addIssue({
        code: 'custom',
        message: `“${PERMISSION_LABELS[gap.permission]}” also needs “${PERMISSION_LABELS[gap.needs]}”.`,
      });
    }
  });

export const teamMemberCreateSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: staffPasswordSchema,
  permissions: permissionsSchema,
});

export const teamMemberUpdateSchema = z
  .object({
    name: nameSchema.optional(),
    permissions: permissionsSchema.optional(),
    status: z.enum(['active', 'disabled']).optional(),
    password: staffPasswordSchema.optional(),
  })
  .refine(
    (v) =>
      v.name !== undefined ||
      v.permissions !== undefined ||
      v.status !== undefined ||
      v.password !== undefined,
    { message: 'Nothing to update.' },
  );

export const customerUpdateSchema = z.object({ codBlocked: z.boolean() });

export const orderStatusUpdateSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  courier: z.string().trim().max(60).optional(),
  awb: z.string().trim().max(60).optional(),
  note: z.string().trim().max(500).optional(),
});

export const orderNoteSchema = z.object({ note: z.string().trim().min(1).max(1000) });

export const adminOrdersQuerySchema = pagingSchema.extend({
  q: z.string().trim().max(80).optional(),
  status: z.enum(ORDER_STATUSES).optional(),
  method: z.enum(PAYMENT_METHODS).optional(),
  paymentStatus: z.enum(['pending', 'paid', 'failed', 'refunded']).optional(),
});

// ---------- admin: catalogue ----------

export const categoryFormSchema = z.object({
  name: nameSchema,
  slug: slugSchema,
  sort: z.number().int().min(0).default(0),
  isVisible: z.boolean().default(true),
  heroImage: imageUrlSchema.nullable().default(null),
  /** A top-level category to sit under (one level of sub-categories). */
  parentId: idSchema.nullable().default(null),
  icon: z.enum(CATEGORY_ICONS).nullable().default(null),
  /** For search results and link previews of the category page. */
  description: z.string().trim().max(300, { message: 'Keep it under 300 characters.' }).default(''),
});

const isoTime = z.iso.datetime({ offset: true, message: 'Pick a date and time.' }).nullable();

export const collectionFormSchema = z
  .object({
    title: nameSchema,
    slug: slugSchema,
    story: z.string().trim().max(2000).default(''),
    heroImage: imageUrlSchema.nullable().default(null),
    sort: z.number().int().min(0).default(0),
    isVisible: z.boolean().default(true),
    /** manual = the pieces picked below, in order; rule = every product matching the rules. */
    kind: z.enum(COLLECTION_KINDS).default('manual'),
    productIds: z.array(idSchema).max(200).default([]),
    rules: collectionRulesSchema.nullable().default(null),
    /** Shown only between these times (either can be empty). */
    startsAt: isoTime.default(null),
    endsAt: isoTime.default(null),
  })
  .refine((c) => c.kind !== 'rule' || c.rules !== null, {
    message: 'Add the rules for this collection.',
    path: ['rules'],
  })
  .refine(
    (c) => c.startsAt === null || c.endsAt === null || new Date(c.endsAt) > new Date(c.startsAt),
    { message: 'The end must be after the start.', path: ['endsAt'] },
  );

export const variantFormSchema = z
  .object({
    id: idSchema.optional(),
    name: z
      .string()
      .trim()
      .min(1, { message: 'Name this option, e.g. gold or one size.' })
      .max(60, { message: 'Keep it under 60 characters.' }),
    sku: z
      .string()
      .trim()
      .toUpperCase()
      .pipe(
        z.string().regex(/^[A-Z0-9-]{3,40}$/, { message: 'SKU: 3–40 letters, numbers, dashes.' }),
      ),
    price: paiseSchema.refine((v) => v > 0, { message: 'Price must be above ₹0.' }),
    mrp: paiseSchema,
    stock: z.number().int().min(0).max(100_000, { message: 'Stock can be at most 100,000.' }),
    swatchHex: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/, { message: 'Use a hex colour like #F6C9C6, or leave it empty.' })
      .nullable()
      .default(null),
    imageIndex: z.number().int().min(0).nullable().default(null),
    isActive: z.boolean().default(true),
    sort: z.number().int().min(0).default(0),
  })
  .refine((v) => v.mrp >= v.price, {
    message: 'MRP must be at or above the price.',
    path: ['mrp'],
  });

export const personalisationConfigSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, { message: 'Add the label shoppers see, e.g. add her name.' })
    .max(40, { message: 'Keep it under 40 characters.' }),
  maxLength: z
    .number()
    .int()
    .min(1, { message: 'Allow at least 1 character.' })
    .max(40, { message: 'Allow at most 40 characters.' }),
  fonts: z.array(z.enum(PERSONALISATION_FONTS)).min(1, { message: 'Tick at least one font.' }),
});

export const productFormSchema = z
  .object({
    name: nameSchema.max(120),
    slug: slugSchema,
    description: z
      .string()
      .trim()
      .max(4000, { message: 'Keep it under 4,000 characters.' })
      .default(''),
    /** One or two lines under the name on the product page. */
    shortDescription: z
      .string()
      .trim()
      .max(240, { message: 'Keep it under 240 characters.' })
      .default(''),
    details: z
      .string()
      .trim()
      .max(4000, { message: 'Keep it under 4,000 characters.' })
      .default(''),
    /** Only if the product is made by another brand; empty = ours. */
    brand: z
      .string()
      .trim()
      .max(60)
      .nullable()
      .default(null)
      .transform((v) => (v === '' ? null : v)),
    /** Label/value details (material, size, care…), shown as a list on the product page. */
    specs: z.array(productSpecSchema).max(20, { message: 'Use at most 20 details.' }).default([]),
    relations: productRelationsSchema,
    categoryId: idSchema,
    tags: z
      .array(
        z
          .string()
          .trim()
          .toLowerCase()
          .min(1)
          .max(40, { message: 'Keep each tag under 40 characters.' }),
      )
      .max(20, { message: 'Use at most 20 tags.' })
      .default([]),
    images: z.array(imageUrlSchema).max(12, { message: 'Use at most 12 photos.' }).default([]),
    /** Short product videos, shown after the photos on the product page. */
    videos: z.array(videoUrlSchema).max(MEDIA_LIMITS.productVideos).default([]),
    status: z.enum(PRODUCT_STATUSES).default('draft'),
    isNew: z.boolean().default(false),
    isFeatured: z.boolean().default(false),
    isBoxEligible: z.boolean().default(false),
    giftItemCategory: z.string().trim().max(40).nullable().default(null),
    personalisation: personalisationConfigSchema.nullable().default(null),
    /** Search-result title and description; empty = the name and description. */
    seoTitle: z
      .string()
      .trim()
      .max(70, { message: 'Keep it under 70 characters.' })
      .nullable()
      .default(null)
      .transform((v) => (v === '' ? null : v)),
    seoDescription: z
      .string()
      .trim()
      .max(200, { message: 'Keep it under 200 characters.' })
      .nullable()
      .default(null)
      .transform((v) => (v === '' ? null : v)),
    /** Ready-made bundle details (Gifting Studio "ready bundles"); null = not a bundle. */
    bundle: z
      .object({
        occasions: z
          .array(
            z
              .string()
              .trim()
              .toLowerCase()
              .min(1)
              .max(40, { message: 'Keep each occasion under 40 characters.' }),
          )
          .min(1, { message: 'Pick at least one occasion.' })
          .max(10, { message: 'Use at most 10 occasions.' }),
        inside: z
          .string()
          .trim()
          .min(3, { message: 'Say what’s inside.' })
          .max(300, { message: 'Keep it under 300 characters.' }),
      })
      .nullable()
      .default(null),
    variants: z
      .array(variantFormSchema)
      .min(1, { message: 'Add at least one variant.' })
      .max(30, { message: 'Use at most 30 variants.' }),
  })
  .refine((p) => new Set(p.variants.map((v) => v.sku)).size === p.variants.length, {
    message: 'Each variant needs its own SKU.',
    path: ['variants'],
  })
  .refine((p) => !p.isBoxEligible || p.giftItemCategory !== null, {
    message: 'Box-eligible products need a gift item category.',
    path: ['giftItemCategory'],
  });

export const giftBoxFormSchema = z.object({
  name: nameSchema.max(40),
  capacity: z.number().int().min(1).max(20),
  price: paiseSchema,
  image: imageUrlSchema.nullable().default(null),
  sort: z.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
});

export const giftWrapFormSchema = z.object({
  name: nameSchema.max(40),
  hex: z.string().regex(/^#[0-9A-Fa-f]{6}$/, { message: 'Use a hex colour like #F6C9C6.' }),
  price: paiseSchema.default(0),
  isActive: z.boolean().default(true),
});

export const bundleFormSchema = z.object({
  productId: idSchema,
  occasions: z.array(z.string().trim().toLowerCase().min(1).max(40)).min(1).max(10),
  inside: z.string().trim().min(3).max(300),
});

export const reviewModerationSchema = z.object({
  status: z.enum(REVIEW_STATUSES).optional(),
  reply: z.string().trim().max(1000).nullable().optional(),
});

export const mediaSignSchema = z.object({
  folder: z.enum(MEDIA_FOLDERS),
  kind: z.enum(MEDIA_KINDS).default('image'),
});

/** After an upload: the browser names the file; the API looks it up on Cloudinary itself. */
export const mediaRegisterSchema = z.object({
  publicId: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .regex(/^blushandbae\/[\w-]+\/[^\s#?]+$/, { message: 'That isn’t one of the shop’s uploads.' }),
  kind: z.enum(MEDIA_KINDS).default('image'),
  name: z.string().trim().max(200).default(''),
});

const mediaTagSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(40, { message: 'Keep tags under 40 characters.' });

export const focalPointSchema = z.object({
  x: z.number().int().min(0).max(100),
  y: z.number().int().min(0).max(100),
});

export const mediaUpdateSchema = z
  .object({
    name: z.string().trim().max(200),
    alt: z.string().trim().max(300, { message: 'Keep the description under 300 characters.' }),
    tags: z
      .array(mediaTagSchema)
      .max(20, { message: 'Use at most 20 tags.' })
      .transform((t) => [...new Set(t)]),
    focal: focalPointSchema.nullable(),
  })
  .partial()
  .strict();

export const MEDIA_USAGE_FILTERS = ['all', 'used', 'unused'] as const;

export const mediaQuerySchema = pagingSchema.extend({
  limit: z.coerce.number().int().min(1).max(60).default(40),
  q: z.string().trim().max(80).optional(),
  folder: z.enum(MEDIA_FOLDERS).optional(),
  kind: z.enum(MEDIA_KINDS).optional(),
  tag: z.string().trim().toLowerCase().max(40).optional(),
  usage: z.enum(MEDIA_USAGE_FILTERS).default('all'),
  deleted: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

export const mediaReplaceSchema = z.object({ withId: idSchema });

// ---------- inferred types ----------

export type CatalogQuery = z.infer<typeof catalogQuerySchema>;
export type MediaQuery = z.infer<typeof mediaQuerySchema>;
export type MediaUpdate = z.infer<typeof mediaUpdateSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type AddressInput = z.infer<typeof addressSchema>;
export type ReviewInput = z.infer<typeof reviewSchema>;
export type ProfileInput = z.infer<typeof profileSchema>;
export type CartItemInput = z.infer<typeof cartItemSchema>;
export type GiftBoxInput = z.infer<typeof giftBoxInputSchema>;
export type QuoteRequest = z.infer<typeof quoteRequestSchema>;
export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type ContactInput = z.infer<typeof contactSchema>;
export type CouponForm = z.infer<typeof couponFormSchema>;
export type TeamMemberCreateInput = z.infer<typeof teamMemberCreateSchema>;
export type ProductForm = z.infer<typeof productFormSchema>;
export type OrderStatusUpdateInput = z.infer<typeof orderStatusUpdateSchema>;

/** GET /catalog/testimonials: approved reviews for a testimonials section. */
export const testimonialsQuerySchema = z.object({
  minRating: z.coerce.number().int().min(4).max(5).default(4),
  limit: z.coerce.number().int().min(1).max(9).default(6),
});

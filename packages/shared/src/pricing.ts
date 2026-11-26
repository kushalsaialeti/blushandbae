/**
 * Pricing and eligibility (section 11). Pure functions shared by the checkout preview and the
 * API. The server resolves prices from the database, then calls computeQuote(); the browser
 * never supplies a price. All amounts are integer paise.
 */
import type { CodPincodeMode, CouponType, PaymentMethod } from './domain';
import { assertPaise, formatINR, percentOf, type Paise } from './money';
import type { CheckoutSettings, SavingTier } from './schemas';

// ---------- defaults (section 11.1) ----------

export const DEFAULT_CHECKOUT_SETTINGS: CheckoutSettings = {
  onlinePaymentsEnabled: true,
  codEnabled: true,
  codMinOrder: 299_00,
  codMaxOrder: 3_000_00,
  codFee: 39_00,
  codPincodeMode: 'all',
  codPincodes: [],
  codFirstOrderAllowed: true,
  codBlockAfterRto: true,
  prepaidDiscount: 50_00,
  shippingFee: 79_00,
  freeShippingThreshold: 799_00,
  giftWrapFee: 49_00,
  giftBoxSavingTiers: [
    { minItems: 4, percent: 8 },
    { minItems: 6, percent: 12 },
  ],
  paymentWindowMinutes: 30,
};

// ---------- gift boxes ----------

export interface GiftBoxPricingInput {
  boxPrice: Paise;
  /** Price of the chosen wrap / ribbon (0 for the seeded wraps). */
  wrapPrice: Paise;
  itemPrices: readonly Paise[];
}

export interface GiftBoxPrice {
  itemCount: number;
  boxPrice: Paise;
  wrapPrice: Paise;
  itemsTotal: Paise;
  savingPercent: number;
  saving: Paise;
  total: Paise;
  /** The next tier the shopper could reach, for the "add 2 more to save 8%" nudge. */
  nextTier: { itemsNeeded: number; percent: number } | null;
}

/** The highest tier whose item count has been reached (tiers may be in any order). */
export function savingTierFor(itemCount: number, tiers: readonly SavingTier[]): SavingTier | null {
  let best: SavingTier | null = null;
  for (const tier of tiers) {
    if (itemCount >= tier.minItems && (best === null || tier.minItems > best.minItems)) best = tier;
  }
  return best;
}

/** Box price + items − tier saving (on items only) + wrap. Saving rounds down to the paisa. */
export function giftBoxPrice(
  input: GiftBoxPricingInput,
  tiers: readonly SavingTier[],
): GiftBoxPrice {
  const boxPrice = assertPaise(input.boxPrice, 'box price');
  const wrapPrice = assertPaise(input.wrapPrice, 'wrap price');
  let itemsTotal = 0;
  for (const p of input.itemPrices) itemsTotal += assertPaise(p, 'item price');

  const itemCount = input.itemPrices.length;
  const tier = savingTierFor(itemCount, tiers);
  const savingPercent = tier?.percent ?? 0;
  const saving = percentOf(itemsTotal, savingPercent);

  let nextTier: GiftBoxPrice['nextTier'] = null;
  for (const t of tiers) {
    if (t.minItems > itemCount && t.percent > savingPercent) {
      const itemsNeeded = t.minItems - itemCount;
      if (nextTier === null || itemsNeeded < nextTier.itemsNeeded) {
        nextTier = { itemsNeeded, percent: t.percent };
      }
    }
  }

  return {
    itemCount,
    boxPrice,
    wrapPrice,
    itemsTotal,
    savingPercent,
    saving,
    total: boxPrice + wrapPrice + itemsTotal - saving,
    nextTier,
  };
}

// ---------- coupons ----------

export interface CouponRecord {
  code: string;
  type: CouponType;
  /** Paise for flat coupons, whole percent for percent coupons. */
  value: number;
  maxDiscount: Paise | null;
  minOrder: Paise;
  maxUses: number | null;
  /** Uses taken: confirmed orders plus unpaid online orders still holding one. */
  usedCount: number;
  /** Uses allowed per shopper; null = no limit. */
  maxUsesPerCustomer: number | null;
  /** This shopper's uses so far (by account, email or phone), counted the same way. */
  usesByShopper: number;
  firstOrderOnly: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
  isActive: boolean;
}

export const COUPON_REJECTIONS = [
  'not_found',
  'inactive',
  'not_started',
  'expired',
  'used_up',
  'below_minimum',
  'first_order_only',
  'already_used',
] as const;
export type CouponRejection = (typeof COUPON_REJECTIONS)[number];

export type CouponResult =
  | { status: 'applied'; code: string; discount: Paise; message: string }
  | { status: 'rejected'; code: string; reason: CouponRejection; message: string };

export interface CouponContext {
  /** Merchandise subtotal the coupon applies to (items + built boxes). */
  subtotal: Paise;
  /** True when the shopper has no earlier confirmed (non-cancelled) order. */
  isFirstOrder: boolean;
  now: Date;
}

/**
 * Checks a coupon in the order of section 11.2 (active → dates → uses left → minimum order →
 * first-order rule) and returns the discount. Percent discounts round down and respect
 * maxDiscount; no discount ever exceeds the subtotal.
 */
export function applyCoupon(
  code: string,
  coupon: CouponRecord | null,
  ctx: CouponContext,
): CouponResult {
  const subtotal = assertPaise(ctx.subtotal, 'subtotal');
  const display = code.trim().toUpperCase();
  const reject = (reason: CouponRejection, message: string): CouponResult => ({
    status: 'rejected',
    code: display,
    reason,
    message,
  });

  if (coupon === null) return reject('not_found', `We couldn't find the code ${display}.`);
  if (!coupon.isActive) return reject('inactive', `${display} isn't active right now.`);
  if (coupon.startsAt !== null && ctx.now < coupon.startsAt) {
    return reject('not_started', `${display} isn't live yet.`);
  }
  if (coupon.endsAt !== null && ctx.now >= coupon.endsAt) {
    return reject('expired', `${display} has expired.`);
  }
  if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) {
    return reject('used_up', `${display} has been fully used.`);
  }
  if (subtotal < coupon.minOrder) {
    return reject(
      'below_minimum',
      `Add ${formatINR(coupon.minOrder - subtotal)} more to use ${display} (minimum ${formatINR(coupon.minOrder)}).`,
    );
  }
  if (coupon.firstOrderOnly && !ctx.isFirstOrder) {
    return reject('first_order_only', `${display} is for your first order only.`);
  }
  if (coupon.maxUsesPerCustomer !== null && coupon.usesByShopper >= coupon.maxUsesPerCustomer) {
    return reject(
      'already_used',
      coupon.maxUsesPerCustomer === 1
        ? `You've already used ${display}.`
        : `You've used ${display} the most times it allows.`,
    );
  }

  let discount: Paise;
  if (coupon.type === 'flat') {
    discount = assertPaise(coupon.value, 'coupon value');
  } else {
    discount = percentOf(subtotal, coupon.value);
    if (coupon.maxDiscount !== null) discount = Math.min(discount, coupon.maxDiscount);
  }
  discount = Math.min(discount, subtotal);

  return {
    status: 'applied',
    code: coupon.code,
    discount,
    message: `${coupon.code} applied, ${formatINR(discount)} off.`,
  };
}

// ---------- shipping ----------

export function shippingFor(discountedSubtotal: Paise, settings: CheckoutSettings): Paise {
  return discountedSubtotal >= settings.freeShippingThreshold ? 0 : settings.shippingFee;
}

export function freeShippingRemaining(
  discountedSubtotal: Paise,
  settings: CheckoutSettings,
): Paise {
  return Math.max(0, settings.freeShippingThreshold - discountedSubtotal);
}

// ---------- cash on delivery ----------

/** Checked in exactly this order; the first failing rule is the reason shown. */
export const COD_REASONS = [
  'disabled',
  'customer_blocked',
  'rto_history',
  'first_order',
  'below_minimum',
  'above_maximum',
  'pincode_missing',
  'pincode_not_allowed',
] as const;
export type CodReason = (typeof COD_REASONS)[number];

export type CodDecision =
  | { eligible: true; fee: Paise; message: string }
  | { eligible: false; reason: CodReason; message: string };

export interface CodCustomerProfile {
  /** Admin toggled "block COD" on this customer. */
  codBlocked: boolean;
  /** Any earlier order (by account or phone) ended as RTO. */
  hasRtoHistory: boolean;
  /** Any earlier order (by account or phone) was delivered. */
  hasDeliveredOrder: boolean;
}

export const NEW_CUSTOMER: CodCustomerProfile = {
  codBlocked: false,
  hasRtoHistory: false,
  hasDeliveredOrder: false,
};

export interface CodContext {
  /** The amount the courier would collect: the COD order total including the COD fee. */
  orderValue: Paise;
  pincode: string | null | undefined;
  customer: CodCustomerProfile;
}

/** "110001" matches exactly; "110*" matches any pincode that starts with 110. */
export function pincodeMatches(pincode: string, pattern: string): boolean {
  return pattern.endsWith('*') ? pincode.startsWith(pattern.slice(0, -1)) : pincode === pattern;
}

export function pincodeAllowed(
  pincode: string,
  mode: CodPincodeMode,
  patterns: readonly string[],
): boolean {
  if (mode === 'all') return true;
  const listed = patterns.some((p) => pincodeMatches(pincode, p));
  return mode === 'allow' ? listed : !listed;
}

export function evaluateCod(settings: CheckoutSettings, ctx: CodContext): CodDecision {
  const no = (reason: CodReason, message: string): CodDecision => ({
    eligible: false,
    reason,
    message,
  });
  const saveLine =
    settings.onlinePaymentsEnabled && settings.prepaidDiscount > 0
      ? ` Pay online and save ${formatINR(settings.prepaidDiscount)}.`
      : '';

  if (!settings.codEnabled) {
    return no('disabled', `Cash on delivery isn't available right now.${saveLine}`);
  }
  if (ctx.customer.codBlocked) {
    return no('customer_blocked', `Cash on delivery isn't available on this account.${saveLine}`);
  }
  if (settings.codBlockAfterRto && ctx.customer.hasRtoHistory) {
    return no(
      'rto_history',
      `Cash on delivery isn't available because an earlier COD order came back to us.${saveLine}`,
    );
  }
  if (!settings.codFirstOrderAllowed && !ctx.customer.hasDeliveredOrder) {
    return no(
      'first_order',
      `Your first order needs to be paid online. COD unlocks once it's delivered.${saveLine}`,
    );
  }
  if (ctx.orderValue < settings.codMinOrder) {
    return no(
      'below_minimum',
      `Cash on delivery is available on orders from ${formatINR(settings.codMinOrder)}.`,
    );
  }
  if (ctx.orderValue > settings.codMaxOrder) {
    return no(
      'above_maximum',
      `Cash on delivery is available on orders up to ${formatINR(settings.codMaxOrder)}.${saveLine}`,
    );
  }
  const pincode = ctx.pincode?.trim();
  if (!pincode) {
    return no('pincode_missing', 'Enter your pincode to check cash on delivery.');
  }
  if (!pincodeAllowed(pincode, settings.codPincodeMode, settings.codPincodes)) {
    return no(
      'pincode_not_allowed',
      `Cash on delivery isn't available for ${pincode} yet.${saveLine}`,
    );
  }
  return {
    eligible: true,
    fee: settings.codFee,
    message:
      settings.codFee > 0
        ? `Cash on delivery available (${formatINR(settings.codFee)} fee).`
        : 'Cash on delivery available.',
  };
}

// ---------- the quote (section 11.2) ----------

export interface QuoteLine {
  variantId: string;
  /** Current price from the database. */
  unitPrice: Paise;
  quantity: number;
}

export interface QuoteInput {
  settings: CheckoutSettings;
  lines: readonly QuoteLine[];
  giftBoxes: readonly GiftBoxPricingInput[];
  /** The code the shopper typed and the record found for it (null if not found). */
  coupon: { code: string; record: CouponRecord | null } | null;
  giftWrap: boolean;
  pincode: string | null | undefined;
  paymentMethod: PaymentMethod;
  customer: CodCustomerProfile;
  isFirstOrder: boolean;
  now: Date;
}

export interface Quote {
  itemsSubtotal: Paise;
  boxes: GiftBoxPrice[];
  boxesSubtotal: Paise;
  subtotal: Paise;
  coupon: CouponResult | null;
  couponDiscount: Paise;
  shippingFee: Paise;
  freeShippingRemaining: Paise;
  giftWrapFee: Paise;
  /** subtotal − coupon + shipping + gift wrap, before the payment-method adjustment. */
  baseTotal: Paise;
  online: { available: boolean; prepaidDiscount: Paise; total: Paise };
  cod: { decision: CodDecision; fee: Paise; total: Paise };
  selected: { method: PaymentMethod; available: boolean; total: Paise };
}

export function computeQuote(input: QuoteInput): Quote {
  const { settings } = input;

  // 1–2. Subtotal = Σ price × qty, plus built boxes (box price + items − tier saving).
  let itemsSubtotal = 0;
  for (const line of input.lines) {
    if (!Number.isSafeInteger(line.quantity) || line.quantity < 1) {
      throw new RangeError(`quantity must be a positive integer for ${line.variantId}`);
    }
    itemsSubtotal += assertPaise(line.unitPrice, 'unit price') * line.quantity;
  }
  const boxes = input.giftBoxes.map((b) => giftBoxPrice(b, settings.giftBoxSavingTiers));
  const boxesSubtotal = boxes.reduce((sum, b) => sum + b.total, 0);
  const subtotal = itemsSubtotal + boxesSubtotal;

  // 3. Coupon.
  const coupon = input.coupon
    ? applyCoupon(input.coupon.code, input.coupon.record, {
        subtotal,
        isFirstOrder: input.isFirstOrder,
        now: input.now,
      })
    : null;
  const couponDiscount = coupon?.status === 'applied' ? coupon.discount : 0;
  const discountedSubtotal = subtotal - couponDiscount;

  // 4. Shipping on the discounted subtotal.
  const shippingFee = shippingFor(discountedSubtotal, settings);

  // 5. Gift wrap.
  const giftWrapFee = input.giftWrap ? settings.giftWrapFee : 0;

  const baseTotal = discountedSubtotal + shippingFee + giftWrapFee;

  // 6. Online and COD totals.
  const prepaidDiscount = Math.min(settings.prepaidDiscount, baseTotal);
  const online = {
    available: settings.onlinePaymentsEnabled,
    prepaidDiscount,
    total: baseTotal - prepaidDiscount,
  };
  const codTotal = baseTotal + settings.codFee;

  // 7. COD decision.
  const decision = evaluateCod(settings, {
    orderValue: codTotal,
    pincode: input.pincode,
    customer: input.customer,
  });
  const cod = {
    decision,
    fee: decision.eligible ? decision.fee : settings.codFee,
    total: codTotal,
  };

  const selected =
    input.paymentMethod === 'cod'
      ? { method: 'cod' as const, available: decision.eligible, total: cod.total }
      : { method: 'online' as const, available: online.available, total: online.total };

  return {
    itemsSubtotal,
    boxes,
    boxesSubtotal,
    subtotal,
    coupon,
    couponDiscount,
    shippingFee,
    freeShippingRemaining: freeShippingRemaining(discountedSubtotal, settings),
    giftWrapFee,
    baseTotal,
    online,
    cod,
    selected,
  };
}

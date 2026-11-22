/**
 * Response shapes for checkout, orders and payments (section 10). Money is integer paise.
 */
import type { OrderStatus, PaymentMethod, PaymentStatus, PersonalisationFont } from './domain';
import type { Paise } from './money';
import type { CodReason, CouponResult } from './pricing';

export const QUOTE_PROBLEMS = [
  'unavailable',
  'out_of_stock',
  'insufficient_stock',
  'personalisation_required',
  'personalisation_invalid',
  'box_invalid',
] as const;
export type QuoteProblemCode = (typeof QUOTE_PROBLEMS)[number];

/** Something wrong with one bag line. Problems are reported, never silently fixed. */
export interface QuoteProblem {
  /** Position of the line in the request's `items` (or of the box in `giftBoxes`). */
  index: number;
  /** Set when the problem is in a built gift box. */
  box?: true;
  variantId: string;
  code: QuoteProblemCode;
  message: string;
  /** Units left, for out_of_stock / insufficient_stock. */
  available?: number;
}

export interface QuoteLineView {
  index: number;
  variantId: string;
  productId: string;
  productSlug: string;
  productName: string;
  variantName: string;
  image: string | null;
  unitPrice: Paise;
  mrp: Paise;
  quantity: number;
  lineTotal: Paise;
  personalisation: { text: string; font: PersonalisationFont } | null;
}

export interface GiftBoxItemView {
  variantId: string;
  productName: string;
  variantName: string;
  image: string | null;
  unitPrice: Paise;
}

/** A built gift box as priced by the server: box + wrap + items − tier saving. */
export interface QuoteBoxView {
  index: number;
  boxId: string;
  boxName: string;
  capacity: number;
  wrapName: string;
  items: GiftBoxItemView[];
  boxPrice: Paise;
  wrapPrice: Paise;
  itemsTotal: Paise;
  savingPercent: number;
  saving: Paise;
  total: Paise;
  noteTo: string;
  noteFrom: string;
  noteMessage: string;
  hidePrices: boolean;
}

export interface QuoteResponse {
  /** Lines the server could price (problem lines are left out of the totals). */
  lines: QuoteLineView[];
  /** Built gift boxes, each one bag line (problem boxes are left out of the totals). */
  boxes: QuoteBoxView[];
  problems: QuoteProblem[];
  subtotal: Paise;
  coupon: CouponResult | null;
  couponDiscount: Paise;
  shippingFee: Paise;
  freeShippingRemaining: Paise;
  giftWrapFee: Paise;
  online: { available: boolean; prepaidDiscount: Paise; total: Paise };
  cod:
    | { available: true; fee: Paise; total: Paise; message: string }
    | { available: false; fee: Paise; total: Paise; reason: CodReason; message: string };
  selected: { method: PaymentMethod; available: boolean; total: Paise };
}

/** What the browser needs to open the payment sheet (Razorpay Checkout, or the mock dialog). */
export interface PaymentInit {
  provider: 'razorpay' | 'mock';
  keyId: string;
  gatewayOrderId: string;
  amount: Paise;
  currency: 'INR';
  prefill: { name: string; email: string; contact: string };
}

export interface CreateOrderResponse {
  order: { number: string; status: OrderStatus; paymentMethod: PaymentMethod; total: Paise };
  /** Signed token that opens the order without an account (success page, retry). */
  accessToken: string;
  /** Present for online orders. */
  payment: PaymentInit | null;
}

export interface PaymentResultResponse {
  order: { number: string; status: OrderStatus; paymentStatus: PaymentStatus };
}

export interface OrderItemView {
  productName: string;
  variantName: string;
  image: string | null;
  unitPrice: Paise;
  quantity: number;
  lineTotal: Paise;
  personalisation: { text: string; font: PersonalisationFont } | null;
}

export interface OrderTimelineStep {
  status: 'confirmed' | 'packed' | 'shipped' | 'delivered';
  /** ISO time the order reached this step, or null if not yet. */
  at: string | null;
}

/**
 * An order as the customer sees it. `full` views (access token or owner) include the address and
 * items; a lookup by order number + phone shows only the status, timeline and courier.
 */
export interface OrderView {
  number: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  createdAt: string;
  /** Unpaid online orders expire at this time. */
  expiresAt: string | null;
  timeline: OrderTimelineStep[];
  courier: string | null;
  awb: string | null;
  total: Paise;
  full: {
    customerName: string;
    /** Loose items (box contents are listed under their box). */
    items: OrderItemView[];
    boxes: {
      boxName: string;
      wrapName: string;
      boxPrice: Paise;
      saving: Paise;
      noteTo: string;
      noteFrom: string;
      noteMessage: string;
      hidePrices: boolean;
      items: OrderItemView[];
    }[];
    subtotal: Paise;
    couponCode: string | null;
    couponDiscount: Paise;
    shippingFee: Paise;
    giftWrapFee: Paise;
    giftNote: string | null;
    prepaidDiscount: Paise;
    codFee: Paise;
    shippingAddress: {
      name: string;
      phone: string;
      line1: string;
      line2?: string | undefined;
      city: string;
      state: string;
      pincode: string;
    };
  } | null;
}

export interface PincodeLookupResponse {
  pincode: string;
  city: string;
  state: string;
}

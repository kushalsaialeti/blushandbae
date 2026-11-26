/**
 * Domain constants shared by the API and the web app: roles, permissions, the admin cap,
 * order and payment statuses, and the order status transition table (section 11.3).
 */

// ---------- roles & permissions (section 11.4) ----------

export const ROLES = ['customer', 'admin', 'super_admin'] as const;
export type Role = (typeof ROLES)[number];

export const STAFF_ROLES = ['admin', 'super_admin'] as const satisfies readonly Role[];
export type StaffRole = (typeof STAFF_ROLES)[number];

export const USER_STATUSES = ['active', 'disabled'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const PERMISSIONS = [
  'orders',
  'products',
  'content',
  'settings',
  'coupons',
  'customers',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const PERMISSION_LABELS: Readonly<Record<Permission, string>> = {
  orders: 'Orders',
  products: 'Products & categories',
  content: 'Website content (home page, menus, pages)',
  settings: 'COD & checkout rules',
  coupons: 'Coupons',
  customers: 'Customers',
};

/** The super admin can have at most this many active admins at once. */
export const MAX_ACTIVE_ADMINS = 3;

export interface StaffPrincipal {
  role: Role;
  status: UserStatus;
  permissions: readonly Permission[];
}

export function isStaff(role: Role): role is StaffRole {
  return role === 'admin' || role === 'super_admin';
}

/** The super admin implicitly has every permission; disabled staff have none. */
export function hasPermission(principal: StaffPrincipal, permission: Permission): boolean {
  if (principal.status !== 'active') return false;
  if (principal.role === 'super_admin') return true;
  if (principal.role !== 'admin') return false;
  return principal.permissions.includes(permission);
}

export function isPermission(value: string): value is Permission {
  return (PERMISSIONS as readonly string[]).includes(value);
}

// ---------- orders & payments (section 11.3) ----------

export const ORDER_STATUSES = [
  'pending_payment',
  'confirmed',
  'packed',
  'shipped',
  'delivered',
  'cancelled',
  'rto',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_METHODS = ['online', 'cod'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = ['pending', 'paid', 'failed', 'refunded'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** Every allowed status change. Anything not listed here is rejected. */
export const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  pending_payment: ['confirmed', 'cancelled'],
  confirmed: ['packed', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['delivered', 'rto'],
  delivered: [],
  cancelled: [],
  rto: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

export function isTerminalStatus(status: OrderStatus): boolean {
  return ORDER_TRANSITIONS[status].length === 0;
}

/** Statuses that put the reserved stock back on the shelf. */
export function restocksOn(status: OrderStatus): boolean {
  return status === 'cancelled' || status === 'rto';
}

export interface TransitionInput {
  from: OrderStatus;
  to: OrderStatus;
  courier?: string | null | undefined;
  awb?: string | null | undefined;
}

export type TransitionCheck =
  | { ok: true }
  | { ok: false; code: 'invalid_transition' | 'courier_and_awb_required'; message: string };

/** Validates a status change, including "shipped needs courier + AWB". */
export function checkTransition(input: TransitionInput): TransitionCheck {
  if (!canTransition(input.from, input.to)) {
    return {
      ok: false,
      code: 'invalid_transition',
      message: `An order that is ${statusLabel(input.from)} cannot be marked ${statusLabel(input.to)}.`,
    };
  }
  if (input.to === 'shipped' && (!input.courier?.trim() || !input.awb?.trim())) {
    return {
      ok: false,
      code: 'courier_and_awb_required',
      message: 'Add the courier and AWB number before marking the order shipped.',
    };
  }
  return { ok: true };
}

const STATUS_LABELS: Readonly<Record<OrderStatus, string>> = {
  pending_payment: 'awaiting payment',
  confirmed: 'confirmed',
  packed: 'packed',
  shipped: 'shipped',
  delivered: 'delivered',
  cancelled: 'cancelled',
  rto: 'returned to origin',
};

export function statusLabel(status: OrderStatus): string {
  return STATUS_LABELS[status];
}

/** The 4-step customer timeline on the success, track and account pages. */
export const CUSTOMER_TIMELINE = ['confirmed', 'packed', 'shipped', 'delivered'] as const;

// ---------- misc ----------

/** Order numbers are "BB" + a sequence starting at 10001. */
export const ORDER_NUMBER_PREFIX = 'BB';
export const ORDER_NUMBER_START = 10001;

export function formatOrderNumber(sequence: number): string {
  if (!Number.isSafeInteger(sequence) || sequence < ORDER_NUMBER_START) {
    throw new RangeError(`order sequence must be an integer ≥ ${ORDER_NUMBER_START}`);
  }
  return `${ORDER_NUMBER_PREFIX}${sequence}`;
}

export const ORDER_NUMBER_PATTERN = /^BB\d{5,}$/;

export const PERSONALISATION_FONTS = ['script', 'clean', 'cute'] as const;
export type PersonalisationFont = (typeof PERSONALISATION_FONTS)[number];

/** At or below this many units the storefront shows "only n left". */
export const LOW_STOCK_THRESHOLD = 5;

export const REVIEW_STATUSES = ['pending', 'approved', 'hidden'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const PRODUCT_STATUSES = ['active', 'draft', 'archived'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const COUPON_TYPES = ['flat', 'percent'] as const;
export type CouponType = (typeof COUPON_TYPES)[number];

export const COD_PINCODE_MODES = ['all', 'allow', 'block'] as const;
export type CodPincodeMode = (typeof COD_PINCODE_MODES)[number];

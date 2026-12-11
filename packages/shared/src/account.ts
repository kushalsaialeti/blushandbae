/**
 * Accounts (section 3, /account*) and reviews (section 10). Money is integer paise.
 */
import type { OrderStatus, PaymentMethod, ReviewStatus } from './domain';
import type { Paise } from './money';
import type { OrderView } from './checkout';

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  /** The mobile number was confirmed with a one-time code (it can sign in). */
  phoneVerified: boolean;
  /** False for accounts made with Google or a phone code: there is no password to change. */
  hasPassword: boolean;
}

export interface AccountOrderSummary {
  number: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  createdAt: string;
  total: Paise;
  itemCount: number;
  /** First item names, for the list ("Pearl Drop Huggie Hoops + 2 more"). */
  preview: string[];
}

/** A delivered item the shopper can review (one review per order item). */
export interface ReviewableItem {
  orderItemId: string;
  productId: string;
  productSlug: string | null;
  productName: string;
  variantName: string;
  review: { status: ReviewStatus; rating: number } | null;
}

export interface AccountOrderDetail {
  order: OrderView;
  /** Empty until the order is delivered. */
  reviewable: ReviewableItem[];
}

export interface SavedAddress {
  id: string;
  name: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
}

export interface ReviewView {
  id: string;
  rating: number;
  title: string;
  body: string;
  photos: string[];
  /** First name only, e.g. "riya". */
  author: string;
  variantName: string | null;
  createdAt: string;
  reply: string | null;
}

export interface ReviewsResponse {
  summary: {
    average: number;
    count: number;
    /** Approved reviews per star, index 0 = 1 star … index 4 = 5 stars. */
    distribution: [number, number, number, number, number];
  };
  reviews: ReviewView[];
}

/** What the admin sees in the review queue. */
export interface AdminReview extends ReviewView {
  status: ReviewStatus;
  productId: string;
  productName: string;
  orderNumber: string | null;
}

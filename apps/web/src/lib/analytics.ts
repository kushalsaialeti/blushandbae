'use client';

/**
 * Shop analytics (section 13, Phase 8): view_item, add_to_cart, begin_checkout, purchase, in the
 * GA4 ecommerce shape so Google Analytics or Tag Manager can read them. Events go to
 * window.dataLayer (and gtag when it is loaded); nothing is sent when no analytics ID is set.
 * Never personal data: no names, emails, phones or addresses, only products and amounts.
 */
import type { Paise } from '@bb/shared';

export interface AnalyticsItem {
  item_id: string;
  item_name: string;
  /** Rupees (GA4 wants currency units, not paise). */
  price: number;
  quantity: number;
  item_variant?: string;
  item_category?: string;
}

export type ShopEvent =
  | { name: 'view_item'; items: AnalyticsItem[]; value: Paise }
  | { name: 'add_to_cart'; items: AnalyticsItem[]; value: Paise }
  | { name: 'begin_checkout'; items: AnalyticsItem[]; value: Paise }
  | {
      name: 'purchase';
      items: AnalyticsItem[];
      value: Paise;
      transactionId: string;
      shipping: Paise;
    };

interface AnalyticsWindow {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
}

export const rupeesOf = (p: Paise) => Math.round(p) / 100;

/** The GA4 `ecommerce` object for an event (pure, unit-tested). */
export function ecommerceOf(e: ShopEvent): Record<string, unknown> {
  return {
    currency: 'INR',
    value: rupeesOf(e.value),
    items: e.items,
    ...(e.name === 'purchase'
      ? { transaction_id: e.transactionId, shipping: rupeesOf(e.shipping) }
      : {}),
  };
}

export function track(e: ShopEvent): void {
  if (typeof window === 'undefined') return;
  const w = window as unknown as AnalyticsWindow;
  const ecommerce = ecommerceOf(e);
  if (Array.isArray(w.dataLayer)) {
    // GTM convention: clear the previous ecommerce object first.
    w.dataLayer.push({ ecommerce: null });
    w.dataLayer.push({ event: e.name, ecommerce });
  }
  w.gtag?.('event', e.name, ecommerce);
}

/** Fires `purchase` once per order on this device (the success page can be reloaded). */
export function trackPurchaseOnce(e: Extract<ShopEvent, { name: 'purchase' }>): void {
  const key = `bb:purchase:${e.transactionId}`;
  try {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
  } catch {
    // Storage blocked: better to risk a duplicate than to lose the sale.
  }
  track(e);
}

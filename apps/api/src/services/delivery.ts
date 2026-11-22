/**
 * Delivery estimates. TODO(owner): replace with the courier's real serviceability and transit
 * times. Until then every serviceable pincode gets the same window, shown as a range so the site
 * never over-promises.
 */
export const DELIVERY_ESTIMATE = { minDays: 3, maxDays: 5 } as const;

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** YYYY-MM-DD in India time, `days` after `from`. */
export function istDatePlus(from: Date, days: number): string {
  const ist = new Date(from.getTime() + IST_OFFSET_MS);
  ist.setUTCDate(ist.getUTCDate() + days);
  return ist.toISOString().slice(0, 10);
}

export function deliveryWindow(now: Date): {
  etaDays: { min: number; max: number };
  etaDates: { from: string; to: string };
} {
  return {
    etaDays: { min: DELIVERY_ESTIMATE.minDays, max: DELIVERY_ESTIMATE.maxDays },
    etaDates: {
      from: istDatePlus(now, DELIVERY_ESTIMATE.minDays),
      to: istDatePlus(now, DELIVERY_ESTIMATE.maxDays),
    },
  };
}

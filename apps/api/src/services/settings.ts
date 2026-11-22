import {
  DEFAULT_CHECKOUT_SETTINGS,
  checkoutSettingsSchema,
  type CheckoutSettings,
} from '@bb/shared';
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { settings } from '../db/schema';

export const SETTINGS_CACHE_MS = 10_000;

export interface SettingsService {
  getCheckout: () => Promise<CheckoutSettings>;
  /** Called after an admin saves settings (Phase 7). */
  clearCache: () => void;
}

/** Checkout settings (section 11.1), cached for 10 s; falls back to the defaults if unset. */
export function createSettingsService(db: Db, now: () => number = Date.now): SettingsService {
  let cached: { value: CheckoutSettings; at: number } | null = null;
  return {
    async getCheckout() {
      if (cached && now() - cached.at < SETTINGS_CACHE_MS) return cached.value;
      const [row] = await db.select().from(settings).where(eq(settings.id, 1)).limit(1);
      // Validate what is stored: a bad row must never drive pricing.
      const parsed = row ? checkoutSettingsSchema.safeParse(row.checkout) : null;
      const value = parsed?.success ? parsed.data : DEFAULT_CHECKOUT_SETTINGS;
      cached = { value, at: now() };
      return value;
    },
    clearCache() {
      cached = null;
    },
  };
}

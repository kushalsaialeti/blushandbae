import {
  DEFAULT_AUTH_SETTINGS,
  DEFAULT_CHECKOUT_SETTINGS,
  authSettingsSchema,
  checkoutSettingsSchema,
  type AuthSettings,
  type CheckoutSettings,
} from '@bb/shared';
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { settings } from '../db/schema';

export const SETTINGS_CACHE_MS = 10_000;

export interface SettingsService {
  getCheckout: () => Promise<CheckoutSettings>;
  /** Customer sign-in methods the owner switched on (not yet checked against configuration). */
  getAuth: () => Promise<AuthSettings>;
  /** Called after an admin saves settings. */
  clearCache: () => void;
}

/**
 * Checkout settings (section 11.1) and sign-in methods, cached for 10 s; each falls back to its
 * defaults if the stored value is missing or invalid.
 */
export function createSettingsService(db: Db, now: () => number = Date.now): SettingsService {
  let cached: { checkout: CheckoutSettings; auth: AuthSettings; at: number } | null = null;

  async function load() {
    if (cached && now() - cached.at < SETTINGS_CACHE_MS) return cached;
    const [row] = await db.select().from(settings).where(eq(settings.id, 1)).limit(1);
    // Validate what is stored: a bad row must never drive pricing or sign-in.
    const checkout = row ? checkoutSettingsSchema.safeParse(row.checkout) : null;
    const auth = row ? authSettingsSchema.safeParse(row.auth) : null;
    cached = {
      checkout: checkout?.success ? checkout.data : DEFAULT_CHECKOUT_SETTINGS,
      auth: auth?.success ? auth.data : DEFAULT_AUTH_SETTINGS,
      at: now(),
    };
    return cached;
  }

  return {
    getCheckout: async () => (await load()).checkout,
    getAuth: async () => (await load()).auth,
    clearCache() {
      cached = null;
    },
  };
}

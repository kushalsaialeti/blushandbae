/**
 * Server-side fetches to the API (Server Components only). Catalogue reads are cached for
 * 60 s and tagged so the admin can refresh them on save (revalidateTag(tag, 'max'), Phase 7).
 */
import {
  type AuthMethodsResponse,
  type AuthSettings,
  CONTENT_STOREFRONT_CACHE_S,
  DEFAULT_CHECKOUT_SETTINGS,
  DEFAULT_CONTENT,
  type SiteContent,
  type StorefrontSettings,
} from '@bb/shared';
import { cache } from 'react';

const API_URL = process.env.API_URL ?? 'http://localhost:4000';

/**
 * Server-side renders all come from this one machine: the shared secret (same value in both
 * apps) keeps them from using up a single visitor's rate limit. Never sent to the browser.
 */
function apiHeaders(): Record<string, string> {
  const secret = process.env.INTERNAL_API_SECRET;
  return secret
    ? { accept: 'application/json', 'x-bb-internal': secret }
    : { accept: 'application/json' };
}

export const CATALOG_TAG = 'catalog';
/** One collection's page (its landing sections and products). */
export const collectionTag = (slug: string) => `collection:${slug}`;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function errorFrom(status: number, body: unknown): ApiError {
  if (typeof body === 'object' && body !== null && 'error' in body) {
    const e = body.error;
    if (typeof e === 'object' && e !== null && 'code' in e && 'message' in e) {
      return new ApiError(status, String(e.code), String(e.message));
    }
  }
  return new ApiError(status, 'http_error', `API request failed (${status})`);
}

interface GetOptions {
  revalidate?: number;
  tags?: string[];
}

/** GET /api{path}. Throws ApiError for non-2xx answers. */
export async function apiGet<T>(path: string, options: GetOptions = {}): Promise<T> {
  const res = await fetch(`${API_URL}/api${path}`, {
    headers: apiHeaders(),
    next: { revalidate: options.revalidate ?? 60, tags: [CATALOG_TAG, ...(options.tags ?? [])] },
  });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) throw errorFrom(res.status, body);
  return body as T;
}

/**
 * Private, per-shopper reads (an order opened with its access token): never cached, never shared.
 * A 404 becomes null.
 */
export async function apiGetPrivate<T>(path: string): Promise<T | null> {
  const res = await fetch(`${API_URL}/api${path}`, {
    headers: apiHeaders(),
    cache: 'no-store',
  });
  const body: unknown = await res.json().catch(() => null);
  if (res.status === 404) return null;
  if (!res.ok) throw errorFrom(res.status, body);
  return body as T;
}

/** Like apiGet, but a 404 becomes null (the page then calls notFound()). */
export async function apiGetOrNull<T>(path: string, options: GetOptions = {}): Promise<T | null> {
  try {
    return await apiGet<T>(path, options);
  } catch (err: unknown) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

/** Fallback used only if the API cannot be reached while rendering the shell. */
const FALLBACK_SETTINGS: StorefrontSettings = {
  freeShippingThreshold: DEFAULT_CHECKOUT_SETTINGS.freeShippingThreshold,
  shippingFee: DEFAULT_CHECKOUT_SETTINGS.shippingFee,
  prepaidDiscount: DEFAULT_CHECKOUT_SETTINGS.prepaidDiscount,
  giftWrapFee: DEFAULT_CHECKOUT_SETTINGS.giftWrapFee,
  codEnabled: DEFAULT_CHECKOUT_SETTINGS.codEnabled,
  codFee: DEFAULT_CHECKOUT_SETTINGS.codFee,
  codMinOrder: DEFAULT_CHECKOUT_SETTINGS.codMinOrder,
  codMaxOrder: DEFAULT_CHECKOUT_SETTINGS.codMaxOrder,
  codFirstOrderAllowed: DEFAULT_CHECKOUT_SETTINGS.codFirstOrderAllowed,
  codBlockAfterRto: DEFAULT_CHECKOUT_SETTINGS.codBlockAfterRto,
  codPincodesLimited: DEFAULT_CHECKOUT_SETTINGS.codPincodeMode !== 'all',
  onlinePaymentsEnabled: DEFAULT_CHECKOUT_SETTINGS.onlinePaymentsEnabled,
  welcomeOffer: null,
};

/**
 * Public checkout settings for the announcement bar, bag and product pages. The store shell
 * must still render if the API blips, so this falls back to the defaults and logs.
 */
export async function getStorefrontSettings(): Promise<StorefrontSettings> {
  try {
    return await apiGet<StorefrontSettings>('/catalog/settings', {
      revalidate: 30,
      tags: [SETTINGS_TAG],
    });
  } catch (err: unknown) {
    console.error('storefront settings unavailable, using defaults', err);
    return FALLBACK_SETTINGS;
  }
}

/** Cache tags the admin refreshes after a save (see app/admin/actions.ts). */
export const CONTENT_TAG = 'content';
export const SETTINGS_TAG = 'settings';

/**
 * Website content edited in the admin. Cached and tagged so a save shows at once; if the API
 * can't be reached the launch defaults keep the shop readable.
 */
export const getContent = cache(async (): Promise<SiteContent> => {
  try {
    const { content } = await apiGet<{ content: SiteContent }>('/content', {
      // Short, so a scheduled publish shows within a minute even if no refresh reached us.
      revalidate: CONTENT_STOREFRONT_CACHE_S,
      tags: [CONTENT_TAG],
    });
    return content;
  } catch (err: unknown) {
    console.error('website content unavailable, using defaults', err);
    return DEFAULT_CONTENT;
  }
});

/**
 * The sign-in methods shoppers can use right now (never cached: the owner's switch takes effect
 * at once). If the API can't be reached, email and password is offered (the API decides anyway).
 */
export async function getAuthMethods(): Promise<AuthSettings> {
  try {
    const body = await apiGetPrivate<AuthMethodsResponse>('/auth/methods');
    if (body) return body.methods;
  } catch (err: unknown) {
    console.error('sign-in methods unavailable', err);
  }
  return { emailPassword: true, google: false, phoneOtp: false };
}

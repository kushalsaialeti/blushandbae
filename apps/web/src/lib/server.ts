/**
 * Server-side fetches to the API (Server Components only). Catalogue reads are cached for
 * 60 s and tagged so the admin can refresh them on save (revalidateTag(tag, 'max'), Phase 7).
 */
import { DEFAULT_CHECKOUT_SETTINGS, type StorefrontSettings } from '@bb/shared';

const API_URL = process.env.API_URL ?? 'http://localhost:4000';

export const CATALOG_TAG = 'catalog';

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
    headers: { accept: 'application/json' },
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
    headers: { accept: 'application/json' },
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
      tags: ['settings'],
    });
  } catch (err: unknown) {
    console.error('storefront settings unavailable, using defaults', err);
    return FALLBACK_SETTINGS;
  }
}

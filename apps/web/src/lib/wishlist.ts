/**
 * The wishlist lives in the shopper's account (owner request 2026-12-10: saving needs an
 * account). This store is the page's copy of it: filled on sign-in, emptied on sign-out. Changes
 * go through lib/session.ts (toggleWishlist / unsaveWishlist), which talks to the API.
 */
import { create } from 'zustand';

interface WishlistState {
  productIds: string[];
  /** Replaces the list (what the account holds). */
  setIds: (productIds: readonly string[]) => void;
}

export const useWishlistStore = create<WishlistState>()((set) => ({
  productIds: [],
  setIds: (productIds) => {
    set({ productIds: [...productIds] });
  },
}));

/** Before accounts were required, guests' hearts were kept on the device under this key. */
export const LEGACY_WISHLIST_KEY = 'bb:wishlist';

/** Reads (and forgets) a wishlist saved on this device by an older version of the shop. */
export function takeLegacyWishlist(): string[] {
  try {
    const raw = localStorage.getItem(LEGACY_WISHLIST_KEY);
    if (!raw) return [];
    localStorage.removeItem(LEGACY_WISHLIST_KEY);
    const parsed: unknown = JSON.parse(raw);
    const ids =
      typeof parsed === 'object' && parsed !== null && 'state' in parsed
        ? (parsed.state as { productIds?: unknown }).productIds
        : null;
    return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** A heart tapped while signed out: saved once the shopper signs in. */
const PENDING_KEY = 'bb:pending-wish';

export function rememberPendingWish(productId: string): void {
  try {
    sessionStorage.setItem(PENDING_KEY, productId);
  } catch {
    // storage unavailable: the shopper taps the heart again after signing in
  }
}

export function takePendingWish(): string | null {
  try {
    const id = sessionStorage.getItem(PENDING_KEY);
    sessionStorage.removeItem(PENDING_KEY);
    return id;
  } catch {
    return null;
  }
}

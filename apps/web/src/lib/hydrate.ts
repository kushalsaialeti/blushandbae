'use client';

import { useEffect } from 'react';
import { useCartStore } from './cart';
import { useGiftBoxStore } from './giftbox';
import { useUiStore } from './ui';
import { useWishlistStore } from './wishlist';

/**
 * Loads the persisted bag and wishlist after mount, so the server HTML and the first client
 * render agree. Used by the store shell and the checkout shell.
 */
export function useHydrateStores(): boolean {
  const hydrated = useUiStore((s) => s.hydrated);
  const markHydrated = useUiStore((s) => s.markHydrated);
  useEffect(() => {
    void Promise.all([
      useCartStore.persist.rehydrate(),
      useWishlistStore.persist.rehydrate(),
      useGiftBoxStore.persist.rehydrate(),
    ]).then(markHydrated);
  }, [markHydrated]);
  return hydrated;
}

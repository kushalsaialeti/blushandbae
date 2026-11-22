'use client';

import { useHydrateStores } from '@/lib/hydrate';

/** Loads the saved bag in the checkout shell (the store shell does this in StoreChrome). */
export function HydrateStores() {
  useHydrateStores();
  return null;
}

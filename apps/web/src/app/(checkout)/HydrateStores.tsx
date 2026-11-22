'use client';

import { useHydrateStores } from '@/lib/hydrate';
import { useSessionBootstrap } from '@/lib/session';

/** Loads the saved bag and session in the checkout shell (the store shell uses StoreChrome). */
export function HydrateStores() {
  useSessionBootstrap(useHydrateStores());
  return null;
}

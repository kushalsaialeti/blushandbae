/**
 * Wishlist: saved on this device for guests (synced to the account after login in Phase 6).
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

interface WishlistState {
  productIds: string[];
  toggle: (productId: string) => void;
  has: (productId: string) => boolean;
}

export const useWishlistStore = create<WishlistState>()(
  persist(
    (set, get) => ({
      productIds: [],
      toggle: (productId) => {
        set((s) => ({
          productIds: s.productIds.includes(productId)
            ? s.productIds.filter((id) => id !== productId)
            : [productId, ...s.productIds],
        }));
      },
      has: (productId) => get().productIds.includes(productId),
    }),
    {
      name: 'bb:wishlist',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      partialize: (s) => ({ productIds: s.productIds }),
    },
  ),
);

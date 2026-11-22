/**
 * The bag lives in the browser: variant IDs, quantities and personalisation only, never prices
 * (rule 4). Prices are looked up from the API when shown, and checkout re-prices on the server.
 */
import { MAX_LINE_QUANTITY, type PersonalisationFont } from '@bb/shared';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export interface CartPersonalisation {
  text: string;
  font: PersonalisationFont;
}

export interface CartLine {
  /** Same variant + same personalisation = same line. */
  key: string;
  variantId: string;
  quantity: number;
  personalisation?: CartPersonalisation | undefined;
}

interface CartState {
  lines: CartLine[];
  /** "make it a gift" (box, ribbon, note) for the whole order. */
  giftWrap: boolean;
  add: (variantId: string, quantity?: number, personalisation?: CartPersonalisation) => void;
  setQuantity: (key: string, quantity: number) => void;
  remove: (key: string) => void;
  setGiftWrap: (on: boolean) => void;
  clear: () => void;
}

export function lineKey(variantId: string, p?: CartPersonalisation): string {
  return p ? `${variantId}|${p.font}|${p.text.trim()}` : variantId;
}

const clampQty = (n: number) => Math.max(1, Math.min(MAX_LINE_QUANTITY, Math.floor(n)));

export const useCartStore = create<CartState>()(
  persist(
    (set) => ({
      lines: [],
      giftWrap: false,
      add: (variantId, quantity = 1, personalisation) => {
        const p = personalisation
          ? { ...personalisation, text: personalisation.text.trim() }
          : undefined;
        const key = lineKey(variantId, p);
        set((s) => {
          const found = s.lines.find((l) => l.key === key);
          return {
            lines: found
              ? s.lines.map((l) =>
                  l.key === key ? { ...l, quantity: clampQty(l.quantity + quantity) } : l,
                )
              : [...s.lines, { key, variantId, quantity: clampQty(quantity), personalisation: p }],
          };
        });
      },
      setQuantity: (key, quantity) => {
        set((s) => ({
          lines: s.lines.map((l) => (l.key === key ? { ...l, quantity: clampQty(quantity) } : l)),
        }));
      },
      remove: (key) => {
        set((s) => ({ lines: s.lines.filter((l) => l.key !== key) }));
      },
      setGiftWrap: (on) => {
        set({ giftWrap: on });
      },
      clear: () => {
        set({ lines: [], giftWrap: false });
      },
    }),
    {
      name: 'bb:bag',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      // Rehydrated after mount (StoreChrome) so server and first client render match.
      skipHydration: true,
      partialize: (s) => ({ lines: s.lines, giftWrap: s.giftWrap }),
    },
  ),
);

export function bagCount(lines: readonly CartLine[]): number {
  return lines.reduce((n, l) => n + l.quantity, 0);
}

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

/** A built gift box (Gifting Studio): IDs and the note only; the server prices it. */
export interface CartBox {
  key: string;
  boxId: string;
  wrapId: string;
  itemVariantIds: string[];
  noteTo: string;
  noteFrom: string;
  noteMessage: string;
  hidePrices: boolean;
}

interface CartState {
  lines: CartLine[];
  /** Built gift boxes, each one bag line (quantity 1). */
  boxes: CartBox[];
  addBox: (box: Omit<CartBox, 'key'>) => void;
  /** "make it a gift" (box, ribbon, note) for the whole order. */
  giftWrap: boolean;
  add: (variantId: string, quantity?: number, personalisation?: CartPersonalisation) => void;
  setQuantity: (key: string, quantity: number) => void;
  /** Removes a line or a box by its key. */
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
      boxes: [],
      giftWrap: false,
      addBox: (box) => {
        const key = `box-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
        set((s) => ({ boxes: [...s.boxes, { ...box, key }] }));
      },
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
        set((s) => ({
          lines: s.lines.filter((l) => l.key !== key),
          boxes: s.boxes.filter((b) => b.key !== key),
        }));
      },
      setGiftWrap: (on) => {
        set({ giftWrap: on });
      },
      clear: () => {
        set({ lines: [], boxes: [], giftWrap: false });
      },
    }),
    {
      name: 'bb:bag',
      version: 2,
      // v1 bags had no gift boxes.
      migrate: (persisted) => ({
        boxes: [],
        ...(typeof persisted === 'object' && persisted !== null ? persisted : {}),
      }),
      storage: createJSONStorage(() => localStorage),
      // Rehydrated after mount (StoreChrome) so server and first client render match.
      skipHydration: true,
      partialize: (s) => ({ lines: s.lines, boxes: s.boxes, giftWrap: s.giftWrap }),
    },
  ),
);

export function bagCount(lines: readonly CartLine[], boxes: readonly CartBox[] = []): number {
  return lines.reduce((n, l) => n + l.quantity, 0) + boxes.length;
}

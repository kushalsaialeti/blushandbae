/**
 * The box being built in the Gifting Studio (section 7: zustand with persist). IDs and the note
 * only; prices come from the gifting config and the server re-prices at checkout.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export const NOTE_MAX = 160;
export const NOTE_NAME_MAX = 40;
export type BuilderStep = 1 | 2 | 3 | 4;

export interface GiftBoxDraft {
  step: BuilderStep;
  boxId: string | null;
  wrapId: string | null;
  itemVariantIds: string[];
  noteTo: string;
  noteFrom: string;
  noteMessage: string;
  hidePrices: boolean;
}

interface GiftBoxState extends GiftBoxDraft {
  setStep: (step: BuilderStep) => void;
  /** Picks a box; items beyond its capacity are dropped (newest first). */
  chooseBox: (boxId: string, capacity: number) => void;
  toggleItem: (variantId: string, capacity: number) => void;
  removeItem: (variantId: string) => void;
  setWrap: (wrapId: string) => void;
  setNote: (patch: Partial<Pick<GiftBoxDraft, 'noteTo' | 'noteFrom' | 'noteMessage'>>) => void;
  setHidePrices: (on: boolean) => void;
  /** "put these in a box" from the gift finder. */
  prefill: (boxId: string, itemVariantIds: string[]) => void;
  reset: () => void;
}

const EMPTY: GiftBoxDraft = {
  step: 1,
  boxId: null,
  wrapId: null,
  itemVariantIds: [],
  noteTo: '',
  noteFrom: '',
  noteMessage: '',
  hidePrices: true,
};

export const useGiftBoxStore = create<GiftBoxState>()(
  persist(
    (set) => ({
      ...EMPTY,
      setStep: (step) => {
        set({ step });
      },
      chooseBox: (boxId, capacity) => {
        set((s) => ({ boxId, itemVariantIds: s.itemVariantIds.slice(0, capacity) }));
      },
      toggleItem: (variantId, capacity) => {
        set((s) => {
          if (s.itemVariantIds.includes(variantId)) {
            return { itemVariantIds: s.itemVariantIds.filter((id) => id !== variantId) };
          }
          if (s.itemVariantIds.length >= capacity) return {};
          return { itemVariantIds: [...s.itemVariantIds, variantId] };
        });
      },
      removeItem: (variantId) => {
        set((s) => ({ itemVariantIds: s.itemVariantIds.filter((id) => id !== variantId) }));
      },
      setWrap: (wrapId) => {
        set({ wrapId });
      },
      setNote: (patch) => {
        set({
          ...(patch.noteTo === undefined ? {} : { noteTo: patch.noteTo.slice(0, NOTE_NAME_MAX) }),
          ...(patch.noteFrom === undefined
            ? {}
            : { noteFrom: patch.noteFrom.slice(0, NOTE_NAME_MAX) }),
          ...(patch.noteMessage === undefined
            ? {}
            : { noteMessage: patch.noteMessage.slice(0, NOTE_MAX) }),
        });
      },
      setHidePrices: (on) => {
        set({ hidePrices: on });
      },
      prefill: (boxId, itemVariantIds) => {
        set({ ...EMPTY, boxId, itemVariantIds, step: 2 });
      },
      reset: () => {
        set(EMPTY);
      },
    }),
    {
      name: 'bb:giftbox',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      partialize: ({
        step,
        boxId,
        wrapId,
        itemVariantIds,
        noteTo,
        noteFrom,
        noteMessage,
        hidePrices,
      }) => ({ step, boxId, wrapId, itemVariantIds, noteTo, noteFrom, noteMessage, hidePrices }),
    },
  ),
);

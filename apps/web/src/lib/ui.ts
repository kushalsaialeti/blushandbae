import { create } from 'zustand';

/** Store-wide UI state: the bag drawer opens on "add to bag" from anywhere. */
interface UiState {
  bagOpen: boolean;
  /** Set once persisted stores have loaded from this device (avoids hydration mismatches). */
  hydrated: boolean;
  setBagOpen: (open: boolean) => void;
  markHydrated: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  bagOpen: false,
  hydrated: false,
  setBagOpen: (open) => {
    set({ bagOpen: open });
  },
  markHydrated: () => {
    set({ hydrated: true });
  },
}));

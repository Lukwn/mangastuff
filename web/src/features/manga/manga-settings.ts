import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface MangaPageSettingsState {
  /** Newest chapter first (like most sources list them). */
  chaptersDescending: boolean;
  hideRead: boolean;
  showSimilar: boolean;
  toggleChaptersDescending: () => void;
  setHideRead: (hideRead: boolean) => void;
  setShowSimilar: (showSimilar: boolean) => void;
}

export const useMangaPageSettings = create<MangaPageSettingsState>()(
  persist(
    (set) => ({
      chaptersDescending: true,
      hideRead: false,
      showSimilar: true,
      toggleChaptersDescending: () => set((state) => ({ chaptersDescending: !state.chaptersDescending })),
      setHideRead: (hideRead) => set({ hideRead }),
      setShowSimilar: (showSimilar) => set({ showSimilar }),
    }),
    { name: 'lector.manga-page-settings', version: 1 },
  ),
);

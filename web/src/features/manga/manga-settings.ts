import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type MangaView = 'volumes' | 'chapters';

interface MangaPageSettingsState {
  view: MangaView;
  /** Newest chapter first (like most sources list them). */
  chaptersDescending: boolean;
  hideRead: boolean;
  showSimilar: boolean;
  toggleChaptersDescending: () => void;
  setHideRead: (hideRead: boolean) => void;
  setShowSimilar: (showSimilar: boolean) => void;
  setView: (view: MangaView) => void;
}

export const useMangaPageSettings = create<MangaPageSettingsState>()(
  persist(
    (set) => ({
      view: 'volumes',
      chaptersDescending: true,
      hideRead: false,
      showSimilar: true,
      toggleChaptersDescending: () => set((state) => ({ chaptersDescending: !state.chaptersDescending })),
      setHideRead: (hideRead) => set({ hideRead }),
      setShowSimilar: (showSimilar) => set({ showSimilar }),
      setView: (view) => set({ view }),
    }),
    { name: 'lector.manga-page-settings', version: 1 },
  ),
);

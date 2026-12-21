import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { type LibrarySortBy, SORT_DEFAULT_DESCENDING } from './library-utils';

interface LibrarySettingsState {
  sortBy: LibrarySortBy;
  descending: boolean;
  unreadOnly: boolean;
  /** Changing the sort resets the direction to that sort's natural one. */
  setSortBy: (sortBy: LibrarySortBy) => void;
  toggleDescending: () => void;
  setUnreadOnly: (unreadOnly: boolean) => void;
}

export const useLibrarySettings = create<LibrarySettingsState>()(
  persist(
    (set) => ({
      sortBy: 'title',
      descending: false,
      unreadOnly: false,
      setSortBy: (sortBy) => set({ sortBy, descending: SORT_DEFAULT_DESCENDING[sortBy] }),
      toggleDescending: () => set((state) => ({ descending: !state.descending })),
      setUnreadOnly: (unreadOnly) => set({ unreadOnly }),
    }),
    { name: 'lector.library-settings', version: 1 },
  ),
);

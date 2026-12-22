import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type GlobalSearchScope = 'all' | 'pinned';

interface BrowseSettingsState {
  /** Languages shown (sources list and global search); null = all. */
  languages: string[] | null;
  lastSourceId: string | null;
  pinnedSourceIds: string[];
  globalSearchScope: GlobalSearchScope;
  /** For sites with a source per language; null = that of the browser. */
  searchLanguage: string | null;
  toggleLanguage: (lang: string, allLanguages: readonly string[]) => void;
  showAllLanguages: () => void;
  setLastSourceId: (sourceId: string) => void;
  togglePinnedSource: (sourceId: string) => void;
  setGlobalSearchScope: (scope: GlobalSearchScope) => void;
  setSearchLanguage: (lang: string) => void;
}

export const useBrowseSettings = create<BrowseSettingsState>()(
  persist(
    (set) => ({
      languages: null,
      lastSourceId: null,
      pinnedSourceIds: [],
      globalSearchScope: 'all',
      searchLanguage: null,
      toggleLanguage: (lang, allLanguages) =>
        set((state) => {
          // From "all", picking a language shows only that one.
          const current = state.languages ?? [];
          const next = current.includes(lang) ? current.filter((item) => item !== lang) : [...current, lang];
          // None or every language selected = no filter.
          const all = next.length === 0 || allLanguages.every((item) => next.includes(item));
          return { languages: all ? null : next };
        }),
      showAllLanguages: () => set({ languages: null }),
      setLastSourceId: (lastSourceId) => set({ lastSourceId }),
      togglePinnedSource: (sourceId) =>
        set((state) => {
          const exists = state.pinnedSourceIds.includes(sourceId);
          const pinnedSourceIds = exists
            ? state.pinnedSourceIds.filter((id) => id !== sourceId)
            : [...state.pinnedSourceIds, sourceId];
          return {
            pinnedSourceIds,
            globalSearchScope: pinnedSourceIds.length === 0 ? 'all' : state.globalSearchScope,
          };
        }),
      setGlobalSearchScope: (globalSearchScope) => set({ globalSearchScope }),
      setSearchLanguage: (searchLanguage) => set({ searchLanguage }),
    }),
    {
      name: 'lector.browse-settings',
      version: 2,
      migrate: (persisted) => {
        const prev = (typeof persisted === 'object' && persisted !== null ? persisted : {}) as Partial<BrowseSettingsState>;
        return {
          languages: prev.languages ?? null,
          lastSourceId: prev.lastSourceId ?? null,
          pinnedSourceIds: Array.isArray(prev.pinnedSourceIds) ? prev.pinnedSourceIds : [],
          globalSearchScope: prev.globalSearchScope === 'pinned' ? 'pinned' : 'all',
        };
      },
    },
  ),
);

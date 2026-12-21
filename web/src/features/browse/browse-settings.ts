import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface BrowseSettingsState {
  /** Languages shown (sources list and global search); null = all. */
  languages: string[] | null;
  lastSourceId: string | null;
  toggleLanguage: (lang: string, allLanguages: readonly string[]) => void;
  showAllLanguages: () => void;
  setLastSourceId: (sourceId: string) => void;
}

export const useBrowseSettings = create<BrowseSettingsState>()(
  persist(
    (set) => ({
      languages: null,
      lastSourceId: null,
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
    }),
    { name: 'lector.browse-settings', version: 1 },
  ),
);

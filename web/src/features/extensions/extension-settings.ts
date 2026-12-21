import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface ExtensionSettingsState {
  /** List extensions marked +18 (NSFW) among the available ones. */
  showNsfw: boolean;
  setShowNsfw: (showNsfw: boolean) => void;
}

export const useExtensionSettings = create<ExtensionSettingsState>()(
  persist(
    (set) => ({
      showNsfw: false,
      setShowNsfw: (showNsfw) => set({ showNsfw }),
    }),
    { name: 'lector.extension-settings', version: 1 },
  ),
);

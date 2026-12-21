import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { DiscoverOrigin } from './anilist-client';

interface HomeSettingsState {
  origin: DiscoverOrigin;
  setOrigin: (origin: DiscoverOrigin) => void;
}

export const useHomeSettings = create<HomeSettingsState>()(
  persist(
    (set) => ({
      origin: 'ALL',
      setOrigin: (origin) => set({ origin }),
    }),
    { name: 'lector.home-settings', version: 1 },
  ),
);

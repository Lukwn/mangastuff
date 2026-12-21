import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type CascadeWidthMode = 'fit-width' | 'max-width' | 'original';

export const MAX_WIDTH_RANGE = { min: 320, max: 1600, step: 20 } as const;
export const PRELOAD_AHEAD_RANGE = { min: 1, max: 8 } as const;

interface ReaderSettingsValues {
  cascadeWidthMode: CascadeWidthMode;
  /** px, used when cascadeWidthMode is 'max-width'. */
  cascadeMaxWidth: number;
  /** Pages decoded ahead of the current one. Higher = smoother, more RAM. */
  preloadAhead: number;
}

interface ReaderSettingsState extends ReaderSettingsValues {
  setCascadeWidthMode: (mode: CascadeWidthMode) => void;
  setCascadeMaxWidth: (px: number) => void;
  setPreloadAhead: (pages: number) => void;
}

const DEFAULTS: ReaderSettingsValues = {
  cascadeWidthMode: 'max-width',
  cascadeMaxWidth: 800,
  preloadAhead: 3,
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const useReaderSettings = create<ReaderSettingsState>()(
  persist(
    (set) => ({
      ...DEFAULTS,
      setCascadeWidthMode: (cascadeWidthMode) => set({ cascadeWidthMode }),
      setCascadeMaxWidth: (px) =>
        set({ cascadeMaxWidth: clamp(Math.round(px), MAX_WIDTH_RANGE.min, MAX_WIDTH_RANGE.max) }),
      setPreloadAhead: (pages) =>
        set({ preloadAhead: clamp(Math.round(pages), PRELOAD_AHEAD_RANGE.min, PRELOAD_AHEAD_RANGE.max) }),
    }),
    { name: 'lector.reader-settings', version: 1 },
  ),
);

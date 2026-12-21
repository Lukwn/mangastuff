import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type ReadingMode = 'cascade' | 'single';
export type ReadingDirection = 'ltr' | 'rtl';
export type CascadeWidthMode = 'fit-width' | 'max-width' | 'original';
export type PagedFitMode = 'screen' | 'width' | 'height' | 'original';

/** Order used by the M key to cycle reading modes. */
export const READING_MODES: readonly ReadingMode[] = ['cascade', 'single'];

export const READING_MODE_LABELS: Record<ReadingMode, string> = {
  cascade: 'Cascada',
  single: 'Página simple',
};

export const MAX_WIDTH_RANGE = { min: 320, max: 1600, step: 20 } as const;
export const PRELOAD_AHEAD_RANGE = { min: 1, max: 8 } as const;

/** Per-manga choices: a webtoon and a manga are not read the same way. */
interface MangaReaderOverrides {
  mode?: ReadingMode;
  direction?: ReadingDirection;
}

interface ReaderSettingsValues {
  /** Used for mangas without their own choice. */
  defaultMode: ReadingMode;
  defaultDirection: ReadingDirection;
  /** Keyed by manga id. */
  mangaOverrides: Record<string, MangaReaderOverrides>;
  cascadeWidthMode: CascadeWidthMode;
  /** px, used when cascadeWidthMode is 'max-width'. */
  cascadeMaxWidth: number;
  pagedFitMode: PagedFitMode;
  /** Pages decoded ahead of the current one. Higher = smoother, more RAM. */
  preloadAhead: number;
}

interface ReaderSettingsState extends ReaderSettingsValues {
  setMangaMode: (mangaId: number, mode: ReadingMode) => void;
  setMangaDirection: (mangaId: number, direction: ReadingDirection) => void;
  setCascadeWidthMode: (mode: CascadeWidthMode) => void;
  setCascadeMaxWidth: (px: number) => void;
  setPagedFitMode: (mode: PagedFitMode) => void;
  setPreloadAhead: (pages: number) => void;
}

// New fields get these defaults on existing installs: persist shallow-merges stored state.
const DEFAULTS: ReaderSettingsValues = {
  defaultMode: 'cascade',
  defaultDirection: 'rtl',
  mangaOverrides: {},
  cascadeWidthMode: 'max-width',
  cascadeMaxWidth: 800,
  pagedFitMode: 'screen',
  preloadAhead: 3,
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const useReaderSettings = create<ReaderSettingsState>()(
  persist(
    (set) => ({
      ...DEFAULTS,
      setMangaMode: (mangaId, mode) =>
        set((state) => ({
          mangaOverrides: { ...state.mangaOverrides, [mangaId]: { ...state.mangaOverrides[mangaId], mode } },
        })),
      setMangaDirection: (mangaId, direction) =>
        set((state) => ({
          mangaOverrides: { ...state.mangaOverrides, [mangaId]: { ...state.mangaOverrides[mangaId], direction } },
        })),
      setCascadeWidthMode: (cascadeWidthMode) => set({ cascadeWidthMode }),
      setCascadeMaxWidth: (px) =>
        set({ cascadeMaxWidth: clamp(Math.round(px), MAX_WIDTH_RANGE.min, MAX_WIDTH_RANGE.max) }),
      setPagedFitMode: (pagedFitMode) => set({ pagedFitMode }),
      setPreloadAhead: (pages) =>
        set({ preloadAhead: clamp(Math.round(pages), PRELOAD_AHEAD_RANGE.min, PRELOAD_AHEAD_RANGE.max) }),
    }),
    { name: 'lector.reader-settings', version: 1 },
  ),
);

/** Effective reading mode and direction for a manga (its override or the defaults). */
export function useMangaReaderConfig(mangaId: number): { mode: ReadingMode; direction: ReadingDirection } {
  const override = useReaderSettings((state) => state.mangaOverrides[mangaId]);
  const defaultMode = useReaderSettings((state) => state.defaultMode);
  const defaultDirection = useReaderSettings((state) => state.defaultDirection);
  return {
    mode: override?.mode ?? defaultMode,
    direction: override?.direction ?? defaultDirection,
  };
}

export function nextReadingMode(mode: ReadingMode): ReadingMode {
  const index = READING_MODES.indexOf(mode);
  return READING_MODES[(index + 1) % READING_MODES.length] ?? 'cascade';
}

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type ReadingMode = 'cascade' | 'single' | 'double';
export type ReadingDirection = 'ltr' | 'rtl';
export type CascadeWidthMode = 'fit-width' | 'max-width' | 'original';
export type MaxWidthUnit = 'px' | '%';
export type PagedFitMode = 'screen' | 'width' | 'height' | 'original';
export type TapZonesMode = 'normal' | 'inverted' | 'off';
export type ReaderBackground = 'black' | 'gray' | 'white';
export type CascadeGap = 0 | 8 | 16;

export const READER_BACKGROUND_CLASS: Record<ReaderBackground, string> = {
  black: 'bg-black',
  gray: 'bg-[#1c1c20]',
  white: 'bg-[#f4f4f6]',
};
export const DIM_OVERLAY_RANGE = { min: 0, max: 70, step: 5 } as const;

/** Order used by the M key to cycle reading modes. */
export const READING_MODES: readonly ReadingMode[] = ['cascade', 'single', 'double'];

export const READING_MODE_LABELS: Record<ReadingMode, string> = {
  cascade: 'Cascada',
  single: 'Página simple',
  double: 'Doble página',
};

export const MAX_WIDTH_RANGE: Record<MaxWidthUnit, { min: number; max: number; step: number }> = {
  px: { min: 320, max: 1600, step: 20 },
  '%': { min: 30, max: 100, step: 5 },
};
export const PRELOAD_AHEAD_RANGE = { min: 1, max: 8 } as const;

/**
 * Settings a manga can override: a webtoon and a manga are not read the same way.
 * Everything else (sizes, preload, tap zones) depends on the device and stays global.
 */
export interface MangaScopedSettings {
  mode: ReadingMode;
  direction: ReadingDirection;
  cascadeWidthMode: CascadeWidthMode;
  pagedFitMode: PagedFitMode;
  /** Double page: show the first page (cover) alone so the spreads line up. */
  coverOffset: boolean;
  /** Paged modes: the white or black border of the scan is not shown. */
  trimMargins: boolean;
  /** Paged modes, fit to screen: a wide page is read by halves. */
  zoomWide: boolean;
}

export type MangaOverrides = Partial<MangaScopedSettings>;
export type SettingsScope = 'manga' | 'default';

interface GlobalSettings {
  cascadeMaxWidth: number;
  cascadeMaxWidthPercent: number;
  cascadeMaxWidthUnit: MaxWidthUnit;
  /** Pages decoded ahead of the current one. Higher = smoother, more RAM. */
  preloadAhead: number;
  tapZones: TapZonesMode;
  pageTransitions: boolean;
  /** The cover opens like a printed volume on entering from its page. */
  tomeOpening: boolean;
  background: ReaderBackground;
  showPageNumber: boolean;
  dimOverlay: number;
  cascadeGap: CascadeGap;
}

interface ReaderSettingsValues extends GlobalSettings {
  defaults: MangaScopedSettings;
  /** Keyed by manga id. */
  mangaOverrides: Record<string, MangaOverrides>;
}

interface ReaderSettingsState extends ReaderSettingsValues {
  /** Writes a manga-scoped setting as this manga's override or as the global default. */
  setScoped: <K extends keyof MangaScopedSettings>(
    scope: SettingsScope,
    mangaId: number,
    key: K,
    value: MangaScopedSettings[K],
  ) => void;
  resetManga: (mangaId: number) => void;
  /** The same manga moved to another source: it is read the same way. */
  copyManga: (fromId: number, toId: number) => void;
  setCascadeMaxWidth: (value: number) => void;
  setCascadeMaxWidthUnit: (unit: MaxWidthUnit) => void;
  setPreloadAhead: (pages: number) => void;
  setTapZones: (mode: TapZonesMode) => void;
  setPageTransitions: (enabled: boolean) => void;
  setTomeOpening: (enabled: boolean) => void;
  setBackground: (background: ReaderBackground) => void;
  setShowPageNumber: (visible: boolean) => void;
  setDimOverlay: (percent: number) => void;
  setCascadeGap: (gap: CascadeGap) => void;
}

const DEFAULTS: ReaderSettingsValues = {
  defaults: {
    mode: 'cascade',
    direction: 'rtl',
    cascadeWidthMode: 'max-width',
    pagedFitMode: 'screen',
    coverOffset: true,
    trimMargins: true,
    zoomWide: true,
  },
  mangaOverrides: {},
  cascadeMaxWidth: 800,
  cascadeMaxWidthPercent: 70,
  cascadeMaxWidthUnit: 'px',
  preloadAhead: 3,
  tapZones: 'normal',
  pageTransitions: true,
  tomeOpening: true,
  background: 'black',
  showPageNumber: false,
  dimOverlay: 0,
  cascadeGap: 0,
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const useReaderSettings = create<ReaderSettingsState>()(
  persist(
    (set) => ({
      ...DEFAULTS,
      setScoped: (scope, mangaId, key, value) =>
        set((state) =>
          scope === 'default'
            ? { defaults: { ...state.defaults, [key]: value } }
            : {
                mangaOverrides: {
                  ...state.mangaOverrides,
                  [mangaId]: { ...state.mangaOverrides[mangaId], [key]: value },
                },
              },
        ),
      resetManga: (mangaId) =>
        set((state) => {
          const rest = { ...state.mangaOverrides };
          delete rest[mangaId];
          return { mangaOverrides: rest };
        }),
      copyManga: (fromId, toId) =>
        set((state) => {
          const overrides = state.mangaOverrides[fromId];
          return overrides ? { mangaOverrides: { ...state.mangaOverrides, [toId]: overrides } } : {};
        }),
      setCascadeMaxWidth: (value) =>
        set((state) => {
          const range = MAX_WIDTH_RANGE[state.cascadeMaxWidthUnit];
          const clamped = clamp(Math.round(value), range.min, range.max);
          return state.cascadeMaxWidthUnit === 'px'
            ? { cascadeMaxWidth: clamped }
            : { cascadeMaxWidthPercent: clamped };
        }),
      setCascadeMaxWidthUnit: (cascadeMaxWidthUnit) => set({ cascadeMaxWidthUnit }),
      setPreloadAhead: (pages) =>
        set({ preloadAhead: clamp(Math.round(pages), PRELOAD_AHEAD_RANGE.min, PRELOAD_AHEAD_RANGE.max) }),
      setTapZones: (tapZones) => set({ tapZones }),
      setPageTransitions: (pageTransitions) => set({ pageTransitions }),
      setTomeOpening: (tomeOpening) => set({ tomeOpening }),
      setBackground: (background) => set({ background }),
      setShowPageNumber: (showPageNumber) => set({ showPageNumber }),
      setDimOverlay: (percent) =>
        set({ dimOverlay: clamp(Math.round(percent), DIM_OVERLAY_RANGE.min, DIM_OVERLAY_RANGE.max) }),
      setCascadeGap: (cascadeGap) => set({ cascadeGap }),
    }),
    {
      name: 'lector.reader-settings',
      version: 5,
      migrate: (persisted, version) => migrateSettings(persisted, version),
    },
  ),
);

/** v1 kept mode/direction defaults flat; later versions only add settings, filled from DEFAULTS. */
function migrateSettings(persisted: unknown, version: number): ReaderSettingsValues {
  if (typeof persisted !== 'object' || persisted === null) return DEFAULTS;
  const old = persisted as Record<string, unknown>;
  if (version >= 2) {
    const oldDefaults =
      typeof old['defaults'] === 'object' && old['defaults'] !== null
        ? (old['defaults'] as Partial<MangaScopedSettings>)
        : {};
    return {
      ...DEFAULTS,
      ...(old as Partial<ReaderSettingsValues>),
      defaults: { ...DEFAULTS.defaults, ...oldDefaults },
    };
  }
  const pick = <T>(key: string, fallback: T): T => (old[key] === undefined ? fallback : (old[key] as T));
  return {
    ...DEFAULTS,
    defaults: {
      mode: pick('defaultMode', DEFAULTS.defaults.mode),
      direction: pick('defaultDirection', DEFAULTS.defaults.direction),
      cascadeWidthMode: pick('cascadeWidthMode', DEFAULTS.defaults.cascadeWidthMode),
      pagedFitMode: pick('pagedFitMode', DEFAULTS.defaults.pagedFitMode),
      coverOffset: DEFAULTS.defaults.coverOffset,
      trimMargins: DEFAULTS.defaults.trimMargins,
      zoomWide: DEFAULTS.defaults.zoomWide,
    },
    mangaOverrides: pick('mangaOverrides', DEFAULTS.mangaOverrides),
    cascadeMaxWidth: pick('cascadeMaxWidth', DEFAULTS.cascadeMaxWidth),
    preloadAhead: pick('preloadAhead', DEFAULTS.preloadAhead),
  };
}

/** Effective manga-scoped settings: the manga's overrides on top of the defaults. */
export function useMangaSettings(mangaId: number): MangaScopedSettings {
  const defaults = useReaderSettings((state) => state.defaults);
  const overrides = useReaderSettings((state) => state.mangaOverrides[mangaId]);
  return { ...defaults, ...overrides };
}

export function nextReadingMode(mode: ReadingMode): ReadingMode {
  const index = READING_MODES.indexOf(mode);
  return READING_MODES[(index + 1) % READING_MODES.length] ?? 'cascade';
}

/** CSS max-width of the cascade column, or undefined when not limited. */
export function useCascadeMaxWidthCss(widthMode: CascadeWidthMode): string | undefined {
  const unit = useReaderSettings((state) => state.cascadeMaxWidthUnit);
  const px = useReaderSettings((state) => state.cascadeMaxWidth);
  const percent = useReaderSettings((state) => state.cascadeMaxWidthPercent);
  if (widthMode !== 'max-width') return undefined;
  return unit === 'px' ? `${px}px` : `${percent}%`;
}

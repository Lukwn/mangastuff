import { useState } from 'react';
import {
  type CascadeGap,
  type CascadeWidthMode,
  DIM_OVERLAY_RANGE,
  MAX_WIDTH_RANGE,
  type MangaScopedSettings,
  type MaxWidthUnit,
  PRELOAD_AHEAD_RANGE,
  type PagedFitMode,
  READING_MODES,
  READING_MODE_LABELS,
  type ReaderBackground,
  type ReadingDirection,
  type SettingsScope,
  type TapZonesMode,
  useMangaSettings,
  useReaderSettings,
} from './reader-settings';

type Option<T> = { value: T; label: string };

const SCOPE_OPTIONS: Option<SettingsScope>[] = [
  { value: 'manga', label: 'Este manga' },
  { value: 'default', label: 'Por defecto' },
];
const MODE_OPTIONS = READING_MODES.map((value) => ({ value, label: READING_MODE_LABELS[value] }));
const DIRECTION_OPTIONS: Option<ReadingDirection>[] = [
  { value: 'rtl', label: 'Derecha a izquierda' },
  { value: 'ltr', label: 'Izquierda a derecha' },
];
const WIDTH_OPTIONS: Option<CascadeWidthMode>[] = [
  { value: 'fit-width', label: 'Ajustar a ancho' },
  { value: 'max-width', label: 'Ancho máximo' },
  { value: 'original', label: 'Original' },
];
const FIT_OPTIONS: Option<PagedFitMode>[] = [
  { value: 'screen', label: 'Pantalla' },
  { value: 'width', label: 'Ancho' },
  { value: 'height', label: 'Alto' },
  { value: 'original', label: 'Original' },
];
const COVER_OPTIONS: Option<'on' | 'off'>[] = [
  { value: 'on', label: 'Portada sola' },
  { value: 'off', label: 'Emparejar desde la 1' },
];
const UNIT_OPTIONS: Option<MaxWidthUnit>[] = [
  { value: 'px', label: 'px' },
  { value: '%', label: '%' },
];
const TAP_OPTIONS: Option<TapZonesMode>[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'inverted', label: 'Invertidas' },
  { value: 'off', label: 'Desactivadas' },
];
const BG_OPTIONS: Option<ReaderBackground>[] = [
  { value: 'black', label: 'Negro' },
  { value: 'gray', label: 'Gris' },
  { value: 'white', label: 'Blanco' },
];
const GAP_OPTIONS: Option<'0' | '8' | '16'>[] = [
  { value: '0', label: 'Sin espacio' },
  { value: '8', label: 'Pequeño' },
  { value: '16', label: 'Amplio' },
];
const TOGGLE_OPTIONS: Option<'on' | 'off'>[] = [
  { value: 'on', label: 'Activado' },
  { value: 'off', label: 'Desactivado' },
];

export function ReaderSettingsPanel({ mangaId }: { mangaId: number }) {
  const store = useReaderSettings();
  const effective = useMangaSettings(mangaId);
  const hasOverrides = Object.keys(store.mangaOverrides[mangaId] ?? {}).length > 0;
  const [scope, setScope] = useState<SettingsScope>('manga');

  // "Este manga" edits (and shows) this manga's effective values; "Por defecto" the
  // values used by every manga without its own choice.
  const values: MangaScopedSettings = scope === 'manga' ? effective : store.defaults;
  const set = <K extends keyof MangaScopedSettings>(key: K, value: MangaScopedSettings[K]) =>
    store.setScoped(scope, mangaId, key, value);
  const unit = store.cascadeMaxWidthUnit;
  const maxWidthValue = unit === 'px' ? store.cascadeMaxWidth : store.cascadeMaxWidthPercent;

  return (
    <div className="space-y-5 text-sm">
      <div className="space-y-2 rounded-lg border border-neutral-800 p-3">
        <Segmented legend="Guardar cambios en" options={SCOPE_OPTIONS} value={scope} onChange={setScope} />
        <div className="flex items-center justify-between gap-2 text-xs text-neutral-500">
          <span>{hasOverrides ? 'Este manga tiene ajustes propios.' : 'Este manga usa los ajustes por defecto.'}</span>
          {hasOverrides && (
            <button
              type="button"
              onClick={() => store.resetManga(mangaId)}
              className="rounded px-2 py-1 text-neutral-300 hover:bg-neutral-800 hover:text-white"
            >
              Restablecer
            </button>
          )}
        </div>
      </div>

      <Segmented
        legend="Modo de lectura · M"
        options={MODE_OPTIONS}
        value={values.mode}
        onChange={(value) => set('mode', value)}
      />

      {values.mode === 'cascade' ? (
        <>
          <Segmented
            legend="Ancho de página"
            options={WIDTH_OPTIONS}
            value={values.cascadeWidthMode}
            onChange={(value) => set('cascadeWidthMode', value)}
          />
          <div className={`space-y-2 ${values.cascadeWidthMode === 'max-width' ? '' : 'opacity-40'}`}>
            <div className="flex items-center justify-between gap-2 text-neutral-400">
              <label htmlFor="reader-max-width">Ancho máximo</label>
              <span className="flex items-center gap-2">
                <span className="tabular-nums text-neutral-200">
                  {maxWidthValue}
                  {unit}
                </span>
                <Segmented compact options={UNIT_OPTIONS} value={unit} onChange={store.setCascadeMaxWidthUnit} />
              </span>
            </div>
            <input
              id="reader-max-width"
              type="range"
              min={MAX_WIDTH_RANGE[unit].min}
              max={MAX_WIDTH_RANGE[unit].max}
              step={MAX_WIDTH_RANGE[unit].step}
              value={maxWidthValue}
              disabled={values.cascadeWidthMode !== 'max-width'}
              onChange={(event) => store.setCascadeMaxWidth(Number(event.target.value))}
              className="w-full accent-neutral-200"
            />
          </div>
          <Segmented
            legend="Separación entre páginas"
            options={GAP_OPTIONS}
            value={String(store.cascadeGap) as '0' | '8' | '16'}
            onChange={(value) => store.setCascadeGap(Number(value) as CascadeGap)}
          />
        </>
      ) : (
        <>
          <Segmented
            legend="Dirección"
            options={DIRECTION_OPTIONS}
            value={values.direction}
            onChange={(value) => set('direction', value)}
          />
          <Segmented
            legend="Ajuste de página"
            options={FIT_OPTIONS}
            value={values.pagedFitMode}
            onChange={(value) => set('pagedFitMode', value)}
          />
          {values.mode === 'double' && (
            <Segmented
              legend="Primera página"
              options={COVER_OPTIONS}
              value={values.coverOffset ? 'on' : 'off'}
              onChange={(value) => set('coverOffset', value === 'on')}
            />
          )}
        </>
      )}

      <hr className="border-neutral-900" />
      <p className="text-xs text-neutral-500">Para todos los mangas en este dispositivo:</p>

      <Segmented legend="Color de fondo" options={BG_OPTIONS} value={store.background} onChange={store.setBackground} />

      <Segmented
        legend="Animación al pasar página / desplazar"
        options={TOGGLE_OPTIONS}
        value={store.pageTransitions ? 'on' : 'off'}
        onChange={(value) => store.setPageTransitions(value === 'on')}
      />

      <Segmented
        legend="Mostrar número de página siempre"
        options={TOGGLE_OPTIONS}
        value={store.showPageNumber ? 'on' : 'off'}
        onChange={(value) => store.setShowPageNumber(value === 'on')}
      />

      <label className="block space-y-2">
        <span className="flex justify-between text-neutral-400">
          <span>Atenuación nocturna</span>
          <span className="tabular-nums text-neutral-200">{store.dimOverlay}%</span>
        </span>
        <input
          type="range"
          min={DIM_OVERLAY_RANGE.min}
          max={DIM_OVERLAY_RANGE.max}
          step={DIM_OVERLAY_RANGE.step}
          value={store.dimOverlay}
          onChange={(event) => store.setDimOverlay(Number(event.target.value))}
          className="w-full accent-neutral-200"
        />
      </label>

      <Segmented legend="Zonas táctiles laterales" options={TAP_OPTIONS} value={store.tapZones} onChange={store.setTapZones} />

      <label className="block space-y-2">
        <span className="flex justify-between text-neutral-400">
          <span>Páginas precargadas</span>
          <span className="tabular-nums text-neutral-200">{store.preloadAhead}</span>
        </span>
        <input
          type="range"
          min={PRELOAD_AHEAD_RANGE.min}
          max={PRELOAD_AHEAD_RANGE.max}
          value={store.preloadAhead}
          onChange={(event) => store.setPreloadAhead(Number(event.target.value))}
          className="w-full accent-neutral-200"
        />
        <span className="block text-xs text-neutral-500">Más páginas: lectura más fluida, más memoria.</span>
      </label>
    </div>
  );
}

interface SegmentedProps<T extends string> {
  legend?: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  compact?: boolean;
}

function Segmented<T extends string>({ legend, options, value, onChange, compact = false }: SegmentedProps<T>) {
  return (
    <fieldset>
      {legend && <legend className="mb-2 text-neutral-400">{legend}</legend>}
      <div
        className={`grid gap-1 rounded-lg bg-neutral-900 ${compact ? 'p-0.5 text-xs' : 'p-1'}`}
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      >
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={`rounded-md transition-colors ${compact ? 'px-2 py-0.5' : 'px-2 py-1.5'} ${
              value === option.value ? 'bg-neutral-700 text-white' : 'text-neutral-400 hover:text-white'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

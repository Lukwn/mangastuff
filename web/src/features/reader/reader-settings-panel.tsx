import {
  type CascadeWidthMode,
  MAX_WIDTH_RANGE,
  PRELOAD_AHEAD_RANGE,
  type PagedFitMode,
  READING_MODES,
  READING_MODE_LABELS,
  type ReadingDirection,
  type ReadingMode,
  useMangaReaderConfig,
  useReaderSettings,
} from './reader-settings';

const MODE_OPTIONS = READING_MODES.map((value) => ({ value, label: READING_MODE_LABELS[value] }));

const DIRECTION_OPTIONS: { value: ReadingDirection; label: string }[] = [
  { value: 'rtl', label: 'Derecha a izquierda' },
  { value: 'ltr', label: 'Izquierda a derecha' },
];

const WIDTH_OPTIONS: { value: CascadeWidthMode; label: string }[] = [
  { value: 'fit-width', label: 'Ajustar a ancho' },
  { value: 'max-width', label: 'Ancho máximo' },
  { value: 'original', label: 'Original' },
];

const FIT_OPTIONS: { value: PagedFitMode; label: string }[] = [
  { value: 'screen', label: 'Pantalla' },
  { value: 'width', label: 'Ancho' },
  { value: 'height', label: 'Alto' },
  { value: 'original', label: 'Original' },
];

export function ReaderSettingsPanel({ mangaId }: { mangaId: number }) {
  const settings = useReaderSettings();
  const { mode, direction } = useMangaReaderConfig(mangaId);

  return (
    <div className="space-y-5 text-sm">
      <Segmented<ReadingMode>
        legend="Modo de lectura (este manga) · M"
        options={MODE_OPTIONS}
        value={mode}
        onChange={(value) => settings.setMangaMode(mangaId, value)}
      />

      {mode === 'cascade' ? (
        <>
          <Segmented<CascadeWidthMode>
            legend="Ancho de página"
            options={WIDTH_OPTIONS}
            value={settings.cascadeWidthMode}
            onChange={settings.setCascadeWidthMode}
          />
          <label className={`block space-y-2 ${settings.cascadeWidthMode === 'max-width' ? '' : 'opacity-40'}`}>
            <span className="flex justify-between text-neutral-400">
              <span>Ancho máximo</span>
              <span className="tabular-nums text-neutral-200">{settings.cascadeMaxWidth}px</span>
            </span>
            <input
              type="range"
              min={MAX_WIDTH_RANGE.min}
              max={MAX_WIDTH_RANGE.max}
              step={MAX_WIDTH_RANGE.step}
              value={settings.cascadeMaxWidth}
              disabled={settings.cascadeWidthMode !== 'max-width'}
              onChange={(event) => settings.setCascadeMaxWidth(Number(event.target.value))}
              className="w-full accent-neutral-200"
            />
          </label>
        </>
      ) : (
        <>
          <Segmented<ReadingDirection>
            legend="Dirección (este manga)"
            options={DIRECTION_OPTIONS}
            value={direction}
            onChange={(value) => settings.setMangaDirection(mangaId, value)}
          />
          <Segmented<PagedFitMode>
            legend="Ajuste de página"
            options={FIT_OPTIONS}
            value={settings.pagedFitMode}
            onChange={settings.setPagedFitMode}
          />
        </>
      )}

      <label className="block space-y-2">
        <span className="flex justify-between text-neutral-400">
          <span>Páginas precargadas</span>
          <span className="tabular-nums text-neutral-200">{settings.preloadAhead}</span>
        </span>
        <input
          type="range"
          min={PRELOAD_AHEAD_RANGE.min}
          max={PRELOAD_AHEAD_RANGE.max}
          value={settings.preloadAhead}
          onChange={(event) => settings.setPreloadAhead(Number(event.target.value))}
          className="w-full accent-neutral-200"
        />
        <span className="block text-xs text-neutral-500">Más páginas: lectura más fluida, más memoria.</span>
      </label>
    </div>
  );
}

interface SegmentedProps<T extends string> {
  legend: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

function Segmented<T extends string>({ legend, options, value, onChange }: SegmentedProps<T>) {
  return (
    <fieldset>
      <legend className="mb-2 text-neutral-400">{legend}</legend>
      <div
        className="grid gap-1 rounded-lg bg-neutral-900 p-1"
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      >
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={`rounded-md px-2 py-1.5 transition-colors ${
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

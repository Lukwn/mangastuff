import { type CascadeWidthMode, MAX_WIDTH_RANGE, PRELOAD_AHEAD_RANGE, useReaderSettings } from './reader-settings';

const WIDTH_MODES: { value: CascadeWidthMode; label: string }[] = [
  { value: 'fit-width', label: 'Ajustar a ancho' },
  { value: 'max-width', label: 'Ancho máximo' },
  { value: 'original', label: 'Original' },
];

export function ReaderSettingsPanel() {
  const settings = useReaderSettings();

  return (
    <div className="space-y-5 text-sm">
      <fieldset className="space-y-2">
        <legend className="mb-2 text-neutral-400">Ancho de página</legend>
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-neutral-900 p-1">
          {WIDTH_MODES.map((mode) => (
            <button
              key={mode.value}
              type="button"
              aria-pressed={settings.cascadeWidthMode === mode.value}
              onClick={() => settings.setCascadeWidthMode(mode.value)}
              className={`rounded-md px-2 py-1.5 transition-colors ${
                settings.cascadeWidthMode === mode.value
                  ? 'bg-neutral-700 text-white'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </fieldset>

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

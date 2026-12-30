import { type ReactNode, useState } from 'react';
import { Segmented, type SegmentOption, SwitchRow } from '../../components/controls';
import { buttonClass } from '../../components/styles';
import { rangeFill } from './range-fill';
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
import { canTrim } from './paged/page-trim';

const SCOPE_OPTIONS: SegmentOption<SettingsScope>[] = [
  { value: 'manga', label: 'Este manga' },
  { value: 'default', label: 'Por defecto' },
];
const MODE_OPTIONS = READING_MODES.map((value) => ({ value, label: READING_MODE_LABELS[value] }));
const DIRECTION_OPTIONS: SegmentOption<ReadingDirection>[] = [
  { value: 'rtl', label: '← Derecha a izq.' },
  { value: 'ltr', label: 'Izq. a derecha →' },
];
const WIDTH_OPTIONS: SegmentOption<CascadeWidthMode>[] = [
  { value: 'fit-width', label: 'Pantalla' },
  { value: 'max-width', label: 'Limitado' },
  { value: 'original', label: 'Original' },
];
const FIT_OPTIONS: SegmentOption<PagedFitMode>[] = [
  { value: 'screen', label: 'Pantalla' },
  { value: 'width', label: 'Ancho' },
  { value: 'height', label: 'Alto' },
  { value: 'original', label: 'Original' },
];
const UNIT_OPTIONS: SegmentOption<MaxWidthUnit>[] = [
  { value: 'px', label: 'px' },
  { value: '%', label: '%' },
];
const TAP_OPTIONS: SegmentOption<TapZonesMode>[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'inverted', label: 'Invertidas' },
  { value: 'off', label: 'Desactivadas' },
];
const BG_OPTIONS: SegmentOption<ReaderBackground>[] = [
  { value: 'black', label: 'Negro' },
  { value: 'gray', label: 'Gris' },
  { value: 'white', label: 'Blanco' },
];
const GAP_OPTIONS: SegmentOption<'0' | '8' | '16'>[] = [
  { value: '0', label: 'Sin espacio' },
  { value: '8', label: 'Pequeño' },
  { value: '16', label: 'Amplio' },
];

export function ReaderSettingsPanel({ mangaId, onCast }: { mangaId: number; onCast: (() => void) | undefined }) {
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
    <div className="space-y-5">
      <button type="button" disabled={!onCast} onClick={onCast} className={buttonClass('secondary', 'md', 'w-full')}>
        Reparto <span className="ml-1 font-medium pointer-coarse:hidden">(tecla P)</span>
      </button>

      <div className="space-y-2.5">
        <Segmented label="Guardar cambios en" options={SCOPE_OPTIONS} value={scope} onChange={setScope} />
        <div className="flex min-h-9 items-center justify-between gap-2 text-[0.8125rem] text-muted">
          <span>{hasOverrides ? 'Este manga tiene ajustes propios.' : 'Este manga usa los ajustes por defecto.'}</span>
          {hasOverrides && (
            <button type="button" onClick={() => store.resetManga(mangaId)} className={buttonClass('ghost', 'sm')}>
              Restablecer
            </button>
          )}
        </div>
      </div>

      <Setting legend={<>Modo de lectura <span className="pointer-coarse:hidden">(tecla M)</span></>}>
        <Segmented options={MODE_OPTIONS} value={values.mode} onChange={(value) => set('mode', value)} />
      </Setting>

      {values.mode === 'cascade' ? (
        <>
          <Setting legend="Ancho de página">
            <Segmented
              options={WIDTH_OPTIONS}
              value={values.cascadeWidthMode}
              onChange={(value) => set('cascadeWidthMode', value)}
            />
          </Setting>
          {values.cascadeWidthMode === 'max-width' && (
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-[0.8125rem] font-medium text-muted">
                <label htmlFor="reader-max-width">Ancho máximo</label>
                <span className="flex items-center gap-2.5">
                  <span className="font-semibold text-fg tabular-nums">
                    {maxWidthValue}
                    {unit}
                  </span>
                  <Segmented compact label="Unidad" options={UNIT_OPTIONS} value={unit} onChange={store.setCascadeMaxWidthUnit} />
                </span>
              </div>
              <input
                id="reader-max-width"
                type="range"
                min={MAX_WIDTH_RANGE[unit].min}
                max={MAX_WIDTH_RANGE[unit].max}
                step={MAX_WIDTH_RANGE[unit].step}
                value={maxWidthValue}
                onChange={(event) => store.setCascadeMaxWidth(Number(event.target.value))}
                className="range w-full"
                style={rangeFill(maxWidthValue, MAX_WIDTH_RANGE[unit].min, MAX_WIDTH_RANGE[unit].max)}
              />
            </div>
          )}
          <Setting legend="Separación entre páginas">
            <Segmented
              options={GAP_OPTIONS}
              value={String(store.cascadeGap) as '0' | '8' | '16'}
              onChange={(value) => store.setCascadeGap(Number(value) as CascadeGap)}
            />
          </Setting>
        </>
      ) : (
        <>
          <Setting legend="Dirección">
            <Segmented
              options={DIRECTION_OPTIONS}
              value={values.direction}
              onChange={(value) => set('direction', value)}
            />
          </Setting>
          <Setting legend="Ajuste de página">
            <Segmented
              options={FIT_OPTIONS}
              value={values.pagedFitMode}
              onChange={(value) => set('pagedFitMode', value)}
            />
          </Setting>
          {canTrim() && (
            <SwitchRow
              label="Recortar márgenes"
              detail="Quita el borde blanco o negro de las páginas escaneadas."
              checked={values.trimMargins}
              onChange={(value) => set('trimMargins', value)}
            />
          )}
          <SwitchRow
            label="Acercar las páginas dobles"
            detail="En pantallas estrechas se ven enteras un momento y después por mitades. Solo con la página ajustada a la pantalla."
            checked={values.zoomWide}
            onChange={(value) => set('zoomWide', value)}
          />
          {values.mode === 'double' && (
            <SwitchRow
              label="Portada sola"
              detail="Si no, las páginas se emparejan desde la primera."
              checked={values.coverOffset}
              onChange={(value) => set('coverOffset', value)}
            />
          )}
        </>
      )}

      <div className="space-y-5 border-t border-line pt-5">
        <h3 className="text-sm font-bold">Para todos los mangas en este dispositivo</h3>

        <Setting legend="Color de fondo">
          <Segmented options={BG_OPTIONS} value={store.background} onChange={store.setBackground} />
        </Setting>
        <Setting legend="Zonas táctiles laterales">
          <Segmented options={TAP_OPTIONS} value={store.tapZones} onChange={store.setTapZones} />
        </Setting>
        <SwitchRow
          label="Animación al pasar página"
          checked={store.pageTransitions}
          onChange={store.setPageTransitions}
        />
        <SwitchRow
          label="Abrir la portada al entrar"
          detail="Como un tomo de papel. Los webtoons entran directamente."
          checked={store.tomeOpening}
          onChange={store.setTomeOpening}
        />
        <SwitchRow
          label="Número de página siempre visible"
          checked={store.showPageNumber}
          onChange={store.setShowPageNumber}
        />

        <label className="block space-y-1">
          <RangeLabel label="Atenuación nocturna" value={`${store.dimOverlay}%`} />
          <input
            type="range"
            min={DIM_OVERLAY_RANGE.min}
            max={DIM_OVERLAY_RANGE.max}
            step={DIM_OVERLAY_RANGE.step}
            value={store.dimOverlay}
            onChange={(event) => store.setDimOverlay(Number(event.target.value))}
            className="range w-full"
            style={rangeFill(store.dimOverlay, DIM_OVERLAY_RANGE.min, DIM_OVERLAY_RANGE.max)}
          />
        </label>

        <label className="block space-y-1">
          <RangeLabel label="Páginas precargadas" value={store.preloadAhead} />
          <input
            type="range"
            min={PRELOAD_AHEAD_RANGE.min}
            max={PRELOAD_AHEAD_RANGE.max}
            value={store.preloadAhead}
            onChange={(event) => store.setPreloadAhead(Number(event.target.value))}
            className="range w-full"
            style={rangeFill(store.preloadAhead, PRELOAD_AHEAD_RANGE.min, PRELOAD_AHEAD_RANGE.max)}
          />
          <span className="block text-[0.8125rem] text-faint">Más páginas: lectura más fluida, más memoria.</span>
        </label>
      </div>
    </div>
  );
}

function Setting({ legend, children }: { legend: ReactNode; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-2 text-[0.8125rem] font-medium text-muted">{legend}</legend>
      {children}
    </fieldset>
  );
}

function RangeLabel({ label, value }: { label: string; value: ReactNode }) {
  return (
    <span className="flex items-center justify-between gap-2 text-[0.8125rem] font-medium text-muted">
      <span>{label}</span>
      <span className="font-semibold text-fg tabular-nums">{value}</span>
    </span>
  );
}

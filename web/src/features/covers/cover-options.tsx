import type { UseQueryResult } from '@tanstack/react-query';
import { type KeyboardEvent, type ReactNode, useRef, useState } from 'react';
import { buttonClass, chipClass } from '../../components/styles';
import type { Clip } from '../clips/clips-api';
import { type CoverSource, clipSource } from './cover-source';
import type { Volume } from './covers-api';
import { localeLabel, localesOf } from './volume-queries';

const TABS = [
  { id: 'volumes', label: 'Tomos' },
  { id: 'clips', label: 'Tus recortes' },
] as const;

export type CoverTabId = (typeof TABS)[number]['id'];

const VOLUME_GRID = 'mt-4 grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2 lg:grid-cols-[repeat(auto-fill,minmax(7.25rem,1fr))]';
const CLIP_COLUMNS = 'mt-4 columns-[3_6.25rem] gap-2 lg:columns-4';
const SELECTED =
  'aria-pressed:after:absolute aria-pressed:after:inset-0 aria-pressed:after:border-4 aria-pressed:after:border-fg aria-pressed:after:shadow-[inset_0_0_0_3px_var(--color-ground)]';
const THUMB = 'transition-opacity duration-150 group-hover:opacity-80';

export function CoverOptions({
  tab,
  onTab,
  volumes,
  clips,
  selected,
  onChoose,
}: {
  tab: CoverTabId;
  onTab: (tab: CoverTabId) => void;
  volumes: { volumes: Volume[]; loading: boolean; failed: boolean; retry: () => void };
  clips: UseQueryResult<Clip[]>;
  /** `key` of the chosen source. */
  selected: string | undefined;
  onChoose: (source: CoverSource) => void;
}) {
  const tabRefs = useRef(new Map<CoverTabId, HTMLButtonElement>());

  const onKeyDown = (event: KeyboardEvent) => {
    const index = TABS.findIndex((item) => item.id === tab);
    const target = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: TABS.length - 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const { id } = TABS[(target + TABS.length) % TABS.length]!;
    onTab(id);
    tabRefs.current.get(id)?.focus();
  };

  return (
    <div className="min-w-0">
      <div
        role="tablist"
        aria-label="De dónde sacar la portada"
        onKeyDown={onKeyDown}
        className="flex flex-wrap gap-x-[0.3em] text-[2.75rem] whitespace-nowrap sm:text-[2.625rem] lg:text-[3.25rem]"
      >
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            ref={(element) => {
              if (element) tabRefs.current.set(id, element);
            }}
            type="button"
            role="tab"
            id={`cover-tab-${id}`}
            aria-selected={tab === id}
            aria-controls="cover-panel"
            tabIndex={tab === id ? 0 : -1}
            onClick={() => onTab(id)}
            className={`title transition-colors ${tab === id ? 'text-fg' : 'text-fg/30 hover:text-obi'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="cover-panel" aria-labelledby={`cover-tab-${tab}`}>
        {tab === 'volumes' ? (
          <Volumes {...volumes} selected={selected} onChoose={onChoose} />
        ) : (
          <Clippings query={clips} selected={selected} onChoose={onChoose} />
        )}
      </div>
    </div>
  );
}

function Volumes({
  volumes,
  loading,
  failed,
  retry,
  selected,
  onChoose,
}: {
  volumes: Volume[];
  loading: boolean;
  failed: boolean;
  retry: () => void;
  selected: string | undefined;
  onChoose: (source: CoverSource) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  if (loading) {
    return (
      <div role="status" className={VOLUME_GRID}>
        <span className="sr-only">Buscando las portadas de sus tomos…</span>
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className="skeleton aspect-[2/3]" />
        ))}
      </div>
    );
  }
  if (failed) return <Failure onRetry={retry}>No se pudieron cargar las portadas de sus tomos.</Failure>;

  const locales = localesOf(volumes);
  const locale = picked && locales.includes(picked) ? picked : locales[0];
  if (!locale) return <p className="mt-5 text-muted">No hay portadas de sus tomos.</p>;

  return (
    <>
      {locales.length > 1 && (
        <div role="group" aria-label="Idioma de la edición" className="mt-3 flex flex-wrap gap-x-3.5">
          {locales.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={item === locale}
              onClick={() => setPicked(item)}
              className={chipClass(item === locale)}
            >
              {localeLabel(item)}
            </button>
          ))}
        </div>
      )}
      <div className={VOLUME_GRID}>
        {volumes.flatMap(({ volume, covers }) =>
          covers
            .filter((cover) => cover.locale === locale)
            .map(({ imageUrl }, edition) => (
              <button
                key={imageUrl}
                type="button"
                aria-label={edition === 0 ? `Tomo ${volume}` : `Tomo ${volume}, edición ${edition + 1}`}
                aria-pressed={selected === imageUrl}
                onClick={() => onChoose({ key: imageUrl, preview: `${imageUrl}?size=512`, full: imageUrl })}
                className={`group relative aspect-[2/3] overflow-hidden bg-raised ${SELECTED}`}
              >
                <img
                  src={`${imageUrl}?size=256`}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className={`h-full w-full object-cover ${THUMB}`}
                />
                <span className="title absolute bottom-0 left-0 bg-ground pt-1.5 pr-2 pb-0.5 text-[1.375rem]">{volume}</span>
              </button>
            )),
        )}
      </div>
    </>
  );
}

function Clippings({
  query,
  selected,
  onChoose,
}: {
  /** Already narrowed to this manga. */
  query: UseQueryResult<Clip[]>;
  selected: string | undefined;
  onChoose: (source: CoverSource) => void;
}) {
  if (query.isPending) {
    return (
      <div role="status" className={VOLUME_GRID}>
        <span className="sr-only">Cargando tus recortes…</span>
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className="skeleton aspect-[2/3]" />
        ))}
      </div>
    );
  }
  const clips = query.data ?? [];
  if (query.isError && clips.length === 0) {
    return <Failure onRetry={() => void query.refetch()}>No se pudieron cargar tus recortes.</Failure>;
  }
  if (clips.length === 0) {
    return (
      <p className="mt-5 max-w-md text-muted">
        Aún no tienes recortes de este manga. Mantén pulsada una viñeta mientras lees.
      </p>
    );
  }
  return (
    <div className={CLIP_COLUMNS}>
      {clips.map((clip) => (
        <button
          key={clip.id}
          type="button"
          aria-label={`${clip.chapterName}, página ${clip.page + 1}`}
          aria-pressed={selected === `clip:${clip.id}`}
          onClick={() => onChoose(clipSource(clip))}
          className={`group relative mb-2 block w-full break-inside-avoid overflow-hidden bg-raised ${SELECTED}`}
          style={{ aspectRatio: `${clip.width} / ${clip.height}` }}
        >
          <img
            src={clip.imageUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className={`block h-full w-full object-cover ${THUMB}`}
          />
        </button>
      ))}
    </div>
  );
}

function Failure({ children, onRetry }: { children: ReactNode; onRetry: () => void }) {
  return (
    <div role="alert" className="mt-5 flex flex-col items-start gap-3">
      <p className="text-danger">{children}</p>
      <button type="button" onClick={onRetry} className={buttonClass()}>
        Reintentar
      </button>
    </div>
  );
}

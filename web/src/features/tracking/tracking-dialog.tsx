import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { MangaDetailFragment, TrackRecordItemFragment, TrackerItemFragment } from '../../graphql/generated/graphql';
import { SearchForm } from '../browse/search-form';
import { storedAniListId } from '../home/home-utils';
import {
  ANILIST_TRACKER_ID,
  trackRecordQueryOptions,
  trackerSearchQueryOptions,
  trackersQueryOptions,
  useBindTrack,
  useUnbindTrack,
  useUpdateTrack,
} from './tracking-queries';
import { isTrackerReady, trackStatusLabel, withKnownFirst } from './tracking-utils';

/** Links the manga with the user's reading lists and edits its status there. */
export function TrackingDialog({ manga, onClose }: { manga: MangaDetailFragment; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const trackers = useQuery(trackersQueryOptions());
  const connected = trackers.data?.filter(isTrackerReady) ?? [];

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose(); // backdrop click
      }}
      aria-labelledby="tracking-dialog-title"
      className="m-0 mt-auto max-h-[85dvh] w-full max-w-none rounded-t-2xl rounded-b-none border border-x-0 border-b-0 border-neutral-800 bg-neutral-950 p-0 pb-[env(safe-area-inset-bottom)] text-neutral-100 backdrop:bg-black/70 sm:m-auto sm:w-[min(34rem,calc(100vw-2rem))] sm:rounded-xl sm:border sm:pb-0"
    >
      <div className="space-y-5 p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 id="tracking-dialog-title" className="text-lg font-semibold">
            Seguimiento
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-neutral-400 hover:bg-neutral-900 hover:text-white"
          >
            ✕
          </button>
        </div>

        {trackers.isPending ? (
          <p className="text-sm text-neutral-500">Cargando…</p>
        ) : trackers.isError ? (
          <p className="text-sm text-neutral-400">No se pudo cargar: {trackers.error.message}</p>
        ) : connected.length === 0 ? (
          <p className="text-sm text-neutral-400">
            Todavía no has conectado ninguna cuenta (AniList, MyAnimeList…).{' '}
            <Link to="/tracking" className="text-neutral-100 underline">
              Conectar una cuenta
            </Link>
          </p>
        ) : (
          <>
            {connected.map((tracker) => {
              const record = manga.trackRecords.nodes.find((item) => item.trackerId === tracker.id);
              return (
                <section key={tracker.id} aria-label={tracker.name} className="space-y-2">
                  <h3 className="flex items-center gap-2 text-sm font-medium">
                    <img src={tracker.icon} alt="" className="size-6 rounded" />
                    {tracker.name}
                  </h3>
                  {record ? (
                    <RecordEditor key={record.id} mangaId={manga.id} tracker={tracker} saved={record} />
                  ) : (
                    <TrackerSearch manga={manga} tracker={tracker} />
                  )}
                </section>
              );
            })}
            <p className="text-xs text-neutral-500">
              <Link to="/tracking" className="underline hover:text-white">
                Gestionar cuentas
              </Link>
            </p>
          </>
        )}
      </div>
    </dialog>
  );
}

const CONTROL =
  'min-h-9 w-full rounded-md border border-neutral-800 bg-black px-2 py-1.5 text-sm focus:border-neutral-500 focus:outline-none disabled:opacity-50';

function RecordEditor({
  mangaId,
  tracker,
  saved,
}: {
  mangaId: number;
  tracker: TrackerItemFragment;
  saved: TrackRecordItemFragment;
}) {
  const remote = useQuery(trackRecordQueryOptions(saved.id));
  const update = useUpdateTrack(mangaId);
  const unbind = useUnbindTrack(mangaId);
  const [confirming, setConfirming] = useState(false);
  const [deleteRemote, setDeleteRemote] = useState(false);
  const record = remote.data ?? saved;
  // Editing before knowing what the site has would overwrite it.
  const locked = !remote.isSuccess || update.isPending || unbind.isPending;
  const error = update.error ?? unbind.error;

  return (
    <div className="space-y-3 rounded-lg border border-neutral-900 p-3">
      <a
        href={record.remoteUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="block truncate text-sm text-neutral-200 underline hover:text-white"
      >
        {record.title}
      </a>
      <div className="grid grid-cols-3 gap-2">
        <label className="space-y-1 text-xs text-neutral-500">
          Estado
          <select
            value={record.status}
            disabled={locked}
            onChange={(event) => update.mutate({ recordId: record.id, status: Number(event.target.value) })}
            className={CONTROL}
          >
            {tracker.statuses.map((status) => (
              <option key={status.value} value={status.value}>
                {trackStatusLabel(status.name)}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs text-neutral-500">
          Capítulo{record.totalChapters > 0 && ` (de ${record.totalChapters})`}
          <ChapterInput
            key={record.lastChapterRead}
            value={record.lastChapterRead}
            disabled={locked}
            onCommit={(lastChapterRead) => update.mutate({ recordId: record.id, lastChapterRead })}
          />
        </label>
        <label className="space-y-1 text-xs text-neutral-500">
          Nota
          <select
            value={tracker.scores.includes(record.displayScore) ? record.displayScore : ''}
            disabled={locked}
            onChange={(event) => update.mutate({ recordId: record.id, scoreString: event.target.value })}
            className={CONTROL}
          >
            {!tracker.scores.includes(record.displayScore) && <option value="">{record.displayScore || '–'}</option>}
            {tracker.scores.map((score) => (
              <option key={score} value={score}>
                {score}
              </option>
            ))}
          </select>
        </label>
      </div>

      {remote.isError && (
        <p className="text-xs text-amber-400">
          No se pudo consultar {tracker.name}: {remote.error.message}{' '}
          <button type="button" onClick={() => void remote.refetch()} className="underline">
            Reintentar
          </button>
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-400">
          No se pudo guardar: {error.message}
        </p>
      )}

      {confirming ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
          {tracker.supportsTrackDeletion && (
            <label className="flex w-full items-center gap-2 text-neutral-400">
              <input
                type="checkbox"
                checked={deleteRemote}
                onChange={(event) => setDeleteRemote(event.target.checked)}
                className="size-4 accent-neutral-200"
              />
              Borrarlo también de mi lista en {tracker.name}
            </label>
          )}
          <button
            type="button"
            disabled={unbind.isPending}
            onClick={() => unbind.mutate({ recordId: record.id, deleteRemoteTrack: deleteRemote })}
            className="rounded-md border border-red-900/60 px-3 py-1.5 text-red-300 hover:bg-red-950/60 disabled:opacity-50"
          >
            Quitar enlace
          </button>
          <button type="button" onClick={() => setConfirming(false)} className="px-2 py-1.5 text-neutral-400">
            Cancelar
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="text-xs text-neutral-500 underline hover:text-white"
        >
          Dejar de seguir
        </button>
      )}
    </div>
  );
}

/** Saved when leaving the field or pressing Enter, not on every digit. */
function ChapterInput({
  value,
  disabled,
  onCommit,
}: {
  value: number;
  disabled: boolean;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const commit = () => {
    const next = Number(draft);
    if (draft.trim() === '' || !Number.isFinite(next) || next < 0) setDraft(String(value));
    else if (next !== value) onCommit(next);
  };
  return (
    <input
      type="number"
      min={0}
      step="any"
      inputMode="decimal"
      value={draft}
      disabled={disabled}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
      }}
      className={CONTROL}
    />
  );
}

function TrackerSearch({ manga, tracker }: { manga: MangaDetailFragment; tracker: TrackerItemFragment }) {
  // Asked for, not automatic: each search is a request to a site that limits them.
  const [query, setQuery] = useState('');
  const search = useQuery(trackerSearchQueryOptions(tracker.id, query));
  const bind = useBindTrack(manga.id);
  const knownId = tracker.id === ANILIST_TRACKER_ID ? (storedAniListId(manga.meta) ?? null) : null;
  const results = withKnownFirst(search.data ?? [], knownId);

  return (
    <div className="space-y-2">
      <SearchForm
        initialQuery={manga.title}
        placeholder={`Buscar en ${tracker.name}`}
        onSearch={(value) => setQuery(value.trim())}
      />
      {query !== '' && search.isPending && <p className="text-xs text-neutral-500">Buscando…</p>}
      {search.isError && <p className="text-xs text-red-400">No se pudo buscar: {search.error.message}</p>}
      {search.isSuccess && results.length === 0 && <p className="text-xs text-neutral-500">Sin resultados.</p>}
      {bind.isError && (
        <p role="alert" className="text-xs text-red-400">
          No se pudo enlazar: {bind.error.message}
        </p>
      )}
      {results.length > 0 && (
        <ul className="max-h-72 space-y-1 overflow-y-auto">
          {results.map((result) => (
            <li key={result.remoteId}>
              <button
                type="button"
                disabled={bind.isPending}
                onClick={() => bind.mutate({ trackerId: tracker.id, remoteId: result.remoteId })}
                className="flex w-full items-center gap-3 rounded-md p-1.5 text-left hover:bg-neutral-900 disabled:opacity-50"
              >
                <img
                  src={result.coverUrl}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="aspect-[2/3] w-10 shrink-0 rounded bg-neutral-900 object-cover"
                />
                <span className="min-w-0">
                  <span className="block truncate text-sm">{result.title}</span>
                  <span className="block truncate text-xs text-neutral-500">
                    {[
                      knownId !== null && result.remoteId === String(knownId) ? 'Coincide' : null,
                      result.publishingType,
                      result.startDate,
                      result.totalChapters > 0 ? `${result.totalChapters} caps.` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

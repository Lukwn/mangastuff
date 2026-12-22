import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { Dialog } from '../../components/dialog';
import { ErrorText, LoadingText } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { TEXT_LINK, buttonClass } from '../../components/styles';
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
  const trackers = useQuery(trackersQueryOptions());
  const connected = trackers.data?.filter(isTrackerReady) ?? [];

  return (
    <Dialog title="Seguimiento" width="34rem" onClose={onClose}>
      {trackers.isPending ? (
        <LoadingText>Cargando…</LoadingText>
      ) : trackers.isError ? (
        <ErrorText>No se pudo cargar: {trackers.error.message}</ErrorText>
      ) : connected.length === 0 ? (
        <div className="space-y-4">
          <p className="text-sm text-muted">
            Todavía no has conectado ninguna cuenta (AniList, MyAnimeList…). Al conectarla, tu progreso se apunta solo.
          </p>
          <Link to="/tracking" className={buttonClass('primary')}>
            Conectar una cuenta
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {connected.map((tracker) => {
            const record = manga.trackRecords.nodes.find((item) => item.trackerId === tracker.id);
            return (
              <section key={tracker.id} aria-label={tracker.name} className="space-y-3">
                <h3 className="flex items-center gap-2.5 text-sm font-bold">
                  <img src={tracker.icon} alt="" className="size-7 rounded-lg" />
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
          <Link to="/tracking" className={`inline-block text-sm ${TEXT_LINK}`}>
            Gestionar cuentas
          </Link>
        </div>
      )}
    </Dialog>
  );
}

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
    <div className="space-y-4 rounded-2xl bg-ground/60 p-4">
      <a
        href={record.remoteUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-1.5 text-[0.9375rem] font-semibold hover:text-accent-text"
      >
        <span className="truncate">{record.title}</span>
        <Icon name="external" className="size-4 text-faint" />
      </a>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 max-sm:[&>:first-child]:col-span-2">
        <label className="block space-y-1.5 text-[0.8125rem] font-medium text-muted">
          Estado
          <select
            value={record.status}
            disabled={locked}
            onChange={(event) => update.mutate({ recordId: record.id, status: Number(event.target.value) })}
            className="field select"
          >
            {tracker.statuses.map((status) => (
              <option key={status.value} value={status.value}>
                {trackStatusLabel(status.name)}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1.5 text-[0.8125rem] font-medium text-muted">
          Capítulo{record.totalChapters > 0 && ` (de ${record.totalChapters})`}
          <ChapterInput
            key={record.lastChapterRead}
            value={record.lastChapterRead}
            disabled={locked}
            onCommit={(lastChapterRead) => update.mutate({ recordId: record.id, lastChapterRead })}
          />
        </label>
        <label className="block space-y-1.5 text-[0.8125rem] font-medium text-muted">
          Nota
          <select
            value={tracker.scores.includes(record.displayScore) ? record.displayScore : ''}
            disabled={locked}
            onChange={(event) => update.mutate({ recordId: record.id, scoreString: event.target.value })}
            className="field select"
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
        <p className="text-sm text-danger">
          No se pudo consultar {tracker.name}: {remote.error.message}{' '}
          <button type="button" onClick={() => void remote.refetch()} className="underline">
            Reintentar
          </button>
        </p>
      )}
      {error && (
        <ErrorText>No se pudo guardar: {error.message}</ErrorText>
      )}

      {confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          {tracker.supportsTrackDeletion && (
            <label className="flex w-full items-center gap-3 pb-1 text-sm text-soft">
              <input
                type="checkbox"
                checked={deleteRemote}
                onChange={(event) => setDeleteRemote(event.target.checked)}
                className="checkbox"
              />
              Borrarlo también de mi lista en {tracker.name}
            </label>
          )}
          <button
            type="button"
            disabled={unbind.isPending}
            onClick={() => unbind.mutate({ recordId: record.id, deleteRemoteTrack: deleteRemote })}
            className={buttonClass('danger', 'sm')}
          >
            Quitar enlace
          </button>
          <button type="button" onClick={() => setConfirming(false)} className={buttonClass('ghost', 'sm')}>
            Cancelar
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className={buttonClass('ghost', 'sm', '-ml-3')}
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
      className="field"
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
    <div className="space-y-3">
      <SearchForm
        initialQuery={manga.title}
        placeholder={`Buscar en ${tracker.name}`}
        onSearch={(value) => setQuery(value.trim())}
      />
      {query !== '' && search.isPending && <LoadingText>Buscando…</LoadingText>}
      {search.isError && <ErrorText>No se pudo buscar: {search.error.message}</ErrorText>}
      {search.isSuccess && results.length === 0 && <p className="text-sm text-muted">Sin resultados.</p>}
      {bind.isError && (
        <ErrorText>No se pudo enlazar: {bind.error.message}</ErrorText>
      )}
      {results.length > 0 && (
        <ul className="-mx-2">
          {results.map((result) => (
            <li key={result.remoteId}>
              <button
                type="button"
                disabled={bind.isPending}
                onClick={() => bind.mutate({ trackerId: tracker.id, remoteId: result.remoteId })}
                className="flex w-full items-center gap-3 rounded-xl p-2 text-left transition-colors hover:bg-raised disabled:opacity-50"
              >
                <img
                  src={result.coverUrl}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="aspect-[2/3] w-11 shrink-0 rounded-cover bg-raised object-cover"
                />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{result.title}</span>
                  <span className="block truncate text-[0.8125rem] text-muted">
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

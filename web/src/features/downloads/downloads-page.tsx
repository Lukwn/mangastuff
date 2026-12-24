import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ConfirmButton, SwitchRow } from '../../components/controls';
import { EmptyState, ErrorBanner, ErrorText, LoadingText } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { MangaCover } from '../../components/manga-cover';
import { NoPermission } from '../../components/no-permission';
import { PageHeader, SectionTitle } from '../../components/page-header';
import { COVER_GRID, buttonClass, iconButtonClass } from '../../components/styles';
import type { DownloadState } from '../../graphql/generated/graphql';
import { coverOf } from '../../lib/own-cover';
import { useCan } from '../../lib/permissions';
import { libraryMangasQueryOptions } from '../library/library-queries';
import { MangaCard } from '../library/manga-card';
import {
  type DownloadQueueItem,
  type DownloadSettings,
  downloadSettingsQueryOptions,
  useClearDownloader,
  useDequeueDownloads,
  useDownloadStatus,
  useDownloadStatusSync,
  useStartDownloader,
  useStopDownloader,
  useUpdateDownloadSettings,
  useUpdateUserDownloadSettings,
} from './download-queries';

const STATE_LABELS: Record<DownloadState, string> = {
  DOWNLOADING: 'Descargando',
  QUEUED: 'En cola',
  ERROR: 'Error',
  FINISHED: 'Completado',
};

export function DownloadsPage() {
  if (!useCan('DOWNLOAD_CHAPTERS')) {
    return <NoPermission detail="Tu cuenta no puede descargar capítulos en el servidor." />;
  }
  return <Downloads />;
}

function Downloads() {
  const status = useDownloadStatus();
  const settings = useQuery(downloadSettingsQueryOptions());
  const library = useQuery(libraryMangasQueryOptions());
  const start = useStartDownloader();
  const stop = useStopDownloader();
  const clear = useClearDownloader();
  const dequeue = useDequeueDownloads();

  useDownloadStatusSync(status.data);

  const queue = status.data?.queue ?? [];
  const isRunning = status.data?.state === 'STARTED';

  const downloadedMangas = useMemo(
    () =>
      (library.data ?? [])
        .filter((manga) => manga.downloadCount > 0)
        .sort((a, b) => b.downloadCount - a.downloadCount || a.title.localeCompare(b.title)),
    [library.data],
  );
  const totalDownloadedChapters = useMemo(
    () => downloadedMangas.reduce((sum, manga) => sum + manga.downloadCount, 0),
    [downloadedMangas],
  );

  const queueError = start.error ?? stop.error ?? clear.error ?? dequeue.error;

  return (
    <div className="space-y-6">
      <div className="space-y-5">
        <PageHeader
          title="Descargas"
          count={queue.length > 0 ? queue.length : undefined}
          actions={
            queue.length > 0 && (
              <>
                <button
                  type="button"
                  disabled={start.isPending || stop.isPending}
                  onClick={() => (isRunning ? stop.mutate() : start.mutate())}
                  className={buttonClass('primary', 'sm')}
                >
                  <Icon name={isRunning ? 'pause' : 'play'} filled={!isRunning} className="size-4" />
                  {isRunning ? 'Pausar' : 'Reanudar'}
                </button>
                <ConfirmButton
                  question="¿Vaciar?"
                  busy={clear.isPending}
                  onConfirm={() => clear.mutate()}
                  className={buttonClass('secondary', 'sm')}
                >
                  Vaciar cola
                </ConfirmButton>
              </>
            )
          }
        />

        {queueError && <ErrorBanner>Error en la cola de descargas: {queueError.message}</ErrorBanner>}
      </div>

      <div className="space-y-10 lg:grid lg:grid-cols-[minmax(0,1fr)_27rem] lg:items-start lg:gap-x-16 lg:space-y-0">
        <div className="min-w-0 space-y-10">
          <section aria-label="Cola de descargas" className="space-y-5">
            {status.isPending ? (
              <LoadingText>Cargando cola de descargas…</LoadingText>
            ) : status.isError ? (
              <ErrorBanner onRetry={() => void status.refetch()}>
                No se pudo cargar la cola de descargas: {status.error.message}
              </ErrorBanner>
            ) : queue.length === 0 ? (
              <EmptyState
                title="La cola de descargas está vacía"
                detail="Entra en la ficha de un manga para guardar capítulos sueltos o lotes completos en el servidor."
              />
            ) : (
              <ul className="space-y-1 panel p-2">
                {queue.map((item) => (
                  <QueueRow
                    key={item.chapter.id}
                    item={item}
                    busy={dequeue.isPending}
                    onRemove={() => dequeue.mutate([item.chapter.id])}
                  />
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="downloaded-mangas-heading" className="space-y-4">
            <SectionTitle
              id="downloaded-mangas-heading"
              subtitle={
                totalDownloadedChapters > 0 &&
                `${totalDownloadedChapters} ${totalDownloadedChapters === 1 ? 'capítulo' : 'capítulos'}`
              }
            >
              Guardado en el servidor
            </SectionTitle>
            {library.isPending ? (
              <LoadingText>Cargando biblioteca…</LoadingText>
            ) : downloadedMangas.length === 0 ? (
              <p className="text-sm text-muted">Todavía no hay capítulos descargados.</p>
            ) : (
              <div className={COVER_GRID}>
                {downloadedMangas.map((manga) => (
                  <MangaCard key={manga.id} manga={manga} />
                ))}
              </div>
            )}
          </section>
        </div>

        <section aria-labelledby="download-settings-heading" className="space-y-4">
          <SectionTitle id="download-settings-heading">Ajustes de descarga</SectionTitle>
          {settings.isPending ? (
            <LoadingText>Cargando ajustes…</LoadingText>
          ) : settings.isError ? (
            <ErrorBanner onRetry={() => void settings.refetch()}>
              No se pudieron cargar los ajustes de descarga: {settings.error.message}
            </ErrorBanner>
          ) : (
            <DownloadSettingsCard
              key={`${settings.data.settings.downloadAsCbz}-${settings.data.userSettings.autoDownloadNewChapters}`}
              initial={settings.data}
            />
          )}
        </section>
      </div>
    </div>
  );
}

function QueueRow({
  item,
  busy,
  onRemove,
}: {
  item: DownloadQueueItem;
  busy: boolean;
  onRemove: () => void;
}) {
  const percent = Math.round(Math.min(1, Math.max(0, item.progress)) * 100);
  const stateLabel =
    item.state === 'DOWNLOADING' ? `${STATE_LABELS.DOWNLOADING} ${percent}%` : STATE_LABELS[item.state];

  return (
    <li className="flex items-center gap-4 p-2">
      <Link to={`/manga/${item.manga.id}`} className="w-12 shrink-0">
        <MangaCover title={item.manga.title} thumbnailUrl={coverOf(item.manga)} />
      </Link>
      <div className="min-w-0 flex-1">
        <Link
          to={`/manga/${item.manga.id}`}
          className="block truncate text-[0.9375rem] font-semibold hover:text-obi"
        >
          {item.manga.title}
        </Link>
        <p className="truncate text-[0.8125rem] text-muted">
          {item.chapter.name} · <span className={item.state === 'ERROR' ? 'text-danger' : ''}>{stateLabel}</span>
        </p>
        {item.state === 'DOWNLOADING' && (
          <div className="mt-2 h-1 overflow-hidden bg-raised" aria-hidden="true">
            <div className="h-full bg-obi transition-[width]" style={{ width: `${percent}%` }} />
          </div>
        )}
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={onRemove}
        aria-label={`Quitar ${item.chapter.name} de la cola`}
        title="Quitar de la cola"
        className={iconButtonClass()}
      >
        <Icon name="close" className="size-4.5" />
      </button>
    </li>
  );
}

function DownloadSettingsCard({ initial }: { initial: DownloadSettings }) {
  const canManageSettings = useCan('MANAGE_SETTINGS');
  const server = useUpdateDownloadSettings();
  const user = useUpdateUserDownloadSettings();
  const savedAsCbz = initial.settings.downloadAsCbz;
  const savedAutoDownload = initial.userSettings.autoDownloadNewChapters;
  const [asCbz, setAsCbz] = useState(savedAsCbz);
  const [autoDownload, setAutoDownload] = useState(savedAutoDownload);
  const [saved, setSaved] = useState(false);

  const dirty = asCbz !== savedAsCbz || autoDownload !== savedAutoDownload;
  const saving = server.isPending || user.isPending;
  const error = server.error ?? user.error;

  const saveSettings = async () => {
    setSaved(false);
    try {
      // Separate requests, and only for what changed: each needs its own permission.
      await Promise.all([
        asCbz !== savedAsCbz && server.mutateAsync({ downloadAsCbz: asCbz }),
        autoDownload !== savedAutoDownload && user.mutateAsync({ autoDownloadNewChapters: autoDownload }),
      ]);
      setSaved(true);
    } catch {
      // Shown from the mutation's error.
    }
  };

  return (
    <div className="space-y-5 panel p-5">
      {canManageSettings && (
        <SwitchRow
          label="Guardar en formato .cbz"
          detail="Empaqueta cada capítulo en un archivo único conservando la calidad original."
          checked={asCbz}
          onChange={(checked) => {
            setSaved(false);
            setAsCbz(checked);
          }}
        />
      )}
      <SwitchRow
        label="Descargar nuevos capítulos automáticamente"
        detail="Cuando se actualice la biblioteca, encola los capítulos nuevos para guardarlos en el servidor."
        checked={autoDownload}
        onChange={(checked) => {
          setSaved(false);
          setAutoDownload(checked);
        }}
      />

      {error && <ErrorText>No se pudieron guardar los ajustes: {error.message}</ErrorText>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {saved && !dirty ? (
          <p role="status" className="text-[0.8125rem] font-medium text-ok">
            Ajustes guardados en el servidor.
          </p>
        ) : (
          <p className="text-[0.8125rem] text-faint">Solo afecta a las descargas nuevas.</p>
        )}
        <button
          type="button"
          disabled={!dirty || saving}
          onClick={() => void saveSettings()}
          className={buttonClass('primary')}
        >
          {saving ? 'Guardando…' : 'Guardar ajustes'}
        </button>
      </div>
    </div>
  );
}

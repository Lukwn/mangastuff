import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ConfirmButton, SwitchRow } from '../../components/controls';
import { EmptyState, ErrorBanner, ErrorText, LoadingText } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { MangaCover } from '../../components/manga-cover';
import { PageHeader, SectionTitle } from '../../components/page-header';
import { COVER_GRID, buttonClass, iconButtonClass } from '../../components/styles';
import type { DownloadState } from '../../graphql/generated/graphql';
import { libraryMangasQueryOptions } from '../library/library-queries';
import { MangaCard } from '../library/manga-card';
import {
  type DownloadQueueItem,
  type DownloadSettings,
  downloadSettingsQueryOptions,
  downloadStatusQueryOptions,
  useClearDownloader,
  useDequeueDownloads,
  useDownloadStatusSync,
  useStartDownloader,
  useStopDownloader,
  useUpdateDownloadSettings,
} from './download-queries';

const STATE_LABELS: Record<DownloadState, string> = {
  DOWNLOADING: 'Descargando',
  QUEUED: 'En cola',
  ERROR: 'Error',
  FINISHED: 'Completado',
};

export function DownloadsPage() {
  const status = useQuery(downloadStatusQueryOptions());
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
    <div className="space-y-10">
      <section aria-label="Cola de descargas" className="space-y-5">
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

        {status.isPending ? (
          <LoadingText>Cargando cola de descargas…</LoadingText>
        ) : status.isError ? (
          <ErrorBanner onRetry={() => void status.refetch()}>
            No se pudo cargar la cola de descargas: {status.error.message}
          </ErrorBanner>
        ) : queue.length === 0 ? (
          <div className="rounded-2xl bg-surface">
            <EmptyState
              icon="download"
              title="La cola de descargas está vacía"
              detail="Entra en la ficha de un manga para guardar capítulos sueltos o lotes completos en el servidor."
            />
          </div>
        ) : (
          <ul className="space-y-1 rounded-2xl bg-surface p-2">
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

      <section aria-labelledby="download-settings-heading" className="max-w-3xl space-y-4">
        <SectionTitle id="download-settings-heading">Ajustes de descarga</SectionTitle>
        {settings.isPending ? (
          <LoadingText>Cargando ajustes…</LoadingText>
        ) : settings.isError ? (
          <ErrorBanner onRetry={() => void settings.refetch()}>
            No se pudieron cargar los ajustes de descarga: {settings.error.message}
          </ErrorBanner>
        ) : (
          <DownloadSettingsCard
            key={`${settings.data.downloadAsCbz}-${settings.data.autoDownloadNewChapters}`}
            initial={settings.data}
          />
        )}
      </section>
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
    <li className="flex items-center gap-4 rounded-xl p-2">
      <Link to={`/manga/${item.manga.id}`} className="w-12 shrink-0">
        <MangaCover title={item.manga.title} thumbnailUrl={item.manga.thumbnailUrl} />
      </Link>
      <div className="min-w-0 flex-1">
        <Link
          to={`/manga/${item.manga.id}`}
          className="block truncate text-[0.9375rem] font-semibold hover:text-accent-text"
        >
          {item.manga.title}
        </Link>
        <p className="truncate text-[0.8125rem] text-muted">
          {item.chapter.name} · <span className={item.state === 'ERROR' ? 'text-danger' : ''}>{stateLabel}</span>
        </p>
        {item.state === 'DOWNLOADING' && (
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-raised" aria-hidden="true">
            <div className="h-full rounded-full bg-accent-hover transition-[width]" style={{ width: `${percent}%` }} />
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
  const update = useUpdateDownloadSettings();
  const [asCbz, setAsCbz] = useState(initial.downloadAsCbz);
  const [autoDownload, setAutoDownload] = useState(initial.autoDownloadNewChapters);
  const [saved, setSaved] = useState(false);

  const dirty = asCbz !== initial.downloadAsCbz || autoDownload !== initial.autoDownloadNewChapters;

  const saveSettings = () => {
    setSaved(false);
    update.mutate(
      {
        downloadAsCbz: asCbz,
        autoDownloadNewChapters: autoDownload,
      },
      {
        onSuccess: () => setSaved(true),
      },
    );
  };

  return (
    <div className="space-y-5 rounded-2xl bg-surface p-5">
      <SwitchRow
        label="Guardar en formato .cbz"
        detail="Empaqueta cada capítulo en un archivo único conservando la calidad original."
        checked={asCbz}
        onChange={(checked) => {
          setSaved(false);
          setAsCbz(checked);
        }}
      />
      <SwitchRow
        label="Descargar nuevos capítulos automáticamente"
        detail="Cuando se actualice la biblioteca, encola los capítulos nuevos para guardarlos en el servidor."
        checked={autoDownload}
        onChange={(checked) => {
          setSaved(false);
          setAutoDownload(checked);
        }}
      />

      {update.isError && <ErrorText>No se pudieron guardar los ajustes: {update.error.message}</ErrorText>}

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
          disabled={!dirty || update.isPending}
          onClick={saveSettings}
          className={buttonClass('primary')}
        >
          {update.isPending ? 'Guardando…' : 'Guardar ajustes'}
        </button>
      </div>
    </div>
  );
}

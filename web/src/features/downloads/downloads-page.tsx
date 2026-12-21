import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { MangaCover } from '../../components/manga-cover';
import type { DownloadState } from '../../graphql/generated/graphql';
import { libraryMangasQueryOptions } from '../library/library-queries';
import { MangaCard } from '../library/manga-card';
import {
  type DownloadQueueItem,
  type DownloadSettings,
  buildWebpConversions,
  downloadSettingsQueryOptions,
  downloadStatusQueryOptions,
  isWebpConversionEnabled,
  useClearDownloader,
  useDequeueDownloads,
  useDownloadStatusSync,
  useStartDownloader,
  useStopDownloader,
  useUpdateDownloadSettings,
  webpQualityPercent,
} from './download-queries';

const GRID =
  'grid grid-cols-3 gap-x-2.5 gap-y-4 sm:grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] sm:gap-x-3 sm:gap-y-5';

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
  const [confirmClear, setConfirmClear] = useState(false);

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
    <div className="space-y-8">
      <section aria-labelledby="downloads-heading" className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <h1 id="downloads-heading" className="mr-auto text-2xl font-semibold tracking-tight">
            Descargas
            {queue.length > 0 && (
              <span className="ml-2 text-base font-normal text-neutral-500 tabular-nums">{queue.length}</span>
            )}
          </h1>
          {queue.length > 0 && (
            <>
              <button
                type="button"
                disabled={start.isPending || stop.isPending}
                onClick={() => (isRunning ? stop.mutate() : start.mutate())}
                className="rounded-md border border-neutral-800 px-3 py-1.5 text-sm text-neutral-200 hover:bg-neutral-900 hover:text-white disabled:opacity-50"
              >
                {isRunning ? 'Pausar' : 'Reanudar'}
              </button>
              {confirmClear ? (
                <div className="flex items-center gap-1.5 text-sm">
                  <span className="text-neutral-400">¿Vaciar?</span>
                  <button
                    type="button"
                    disabled={clear.isPending}
                    onClick={() => clear.mutate(undefined, { onSettled: () => setConfirmClear(false) })}
                    className="rounded-md bg-red-900/60 px-2.5 py-1.5 text-red-100 hover:bg-red-800 disabled:opacity-50"
                  >
                    Sí
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="rounded-md border border-neutral-800 px-2.5 py-1.5 text-neutral-300 hover:text-white"
                  >
                    No
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="rounded-md border border-neutral-800 px-3 py-1.5 text-sm text-neutral-300 hover:bg-neutral-900 hover:text-red-300"
                >
                  Vaciar cola
                </button>
              )}
            </>
          )}
        </div>

        {queueError && (
          <p role="alert" className="text-sm text-red-400">
            Error en la cola de descargas: {queueError.message}
          </p>
        )}

        {status.isPending ? (
          <p className="text-sm text-neutral-500">Cargando cola de descargas…</p>
        ) : status.isError ? (
          <p role="alert" className="text-sm text-red-400">
            No se pudo cargar la cola de descargas: {status.error.message}
          </p>
        ) : queue.length === 0 ? (
          <div className="rounded-lg border border-neutral-900 px-4 py-8 text-center text-sm text-neutral-500">
            <p>La cola de descargas está vacía.</p>
            <p className="mt-1 text-xs text-neutral-600">
              Entra en la ficha de un manga para descargar capítulos sueltos o lotes completos en el servidor.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-neutral-900 rounded-lg border border-neutral-900">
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

      <section aria-labelledby="compression-heading" className="space-y-3">
        <h2 id="compression-heading" className="text-lg font-semibold tracking-tight">
          Almacenamiento y compresión en el servidor
        </h2>
        {settings.isPending ? (
          <p className="text-sm text-neutral-500">Cargando ajustes…</p>
        ) : settings.isError ? (
          <p role="alert" className="text-sm text-red-400">
            No se pudieron cargar los ajustes de descarga: {settings.error.message}
          </p>
        ) : (
          <DownloadSettingsCard
            key={`${settings.data.downloadAsCbz}-${isWebpConversionEnabled(settings.data.downloadConversions)}-${webpQualityPercent(settings.data.downloadConversions)}-${settings.data.autoDownloadNewChapters}`}
            initial={settings.data}
          />
        )}
      </section>

      <section aria-labelledby="downloaded-mangas-heading" className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="downloaded-mangas-heading" className="text-lg font-semibold tracking-tight">
            Descargados en el servidor
          </h2>
          {totalDownloadedChapters > 0 && (
            <span className="text-xs text-neutral-500 tabular-nums">
              {totalDownloadedChapters} {totalDownloadedChapters === 1 ? 'capítulo' : 'capítulos'}
            </span>
          )}
        </div>
        {library.isPending ? (
          <p className="text-sm text-neutral-500">Cargando biblioteca…</p>
        ) : downloadedMangas.length === 0 ? (
          <p className="text-sm text-neutral-500">Todavía no hay capítulos descargados en la VM.</p>
        ) : (
          <div className={GRID}>
            {downloadedMangas.map((manga) => (
              <MangaCard key={manga.id} manga={manga} />
            ))}
          </div>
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
    <li className="flex items-center gap-3 px-3 py-2.5">
      <Link to={`/manga/${item.manga.id}`} className="w-10 shrink-0">
        <MangaCover title={item.manga.title} thumbnailUrl={item.manga.thumbnailUrl} />
      </Link>
      <div className="min-w-0 flex-1 space-y-1">
        <Link to={`/manga/${item.manga.id}`} className="block truncate text-sm font-medium text-neutral-100 hover:underline">
          {item.manga.title}
        </Link>
        <p className="truncate text-xs text-neutral-400">
          {item.chapter.name}
          <span aria-hidden="true" className="mx-1.5 text-neutral-600">
            ·
          </span>
          <span className={item.state === 'ERROR' ? 'text-amber-400' : 'text-neutral-500'}>{stateLabel}</span>
        </p>
        {item.state === 'DOWNLOADING' && (
          <div className="h-1 overflow-hidden rounded-full bg-neutral-800" aria-hidden="true">
            <div className="h-full rounded-full bg-neutral-100 transition-[width]" style={{ width: `${percent}%` }} />
          </div>
        )}
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={onRemove}
        aria-label={`Quitar ${item.chapter.name} de la cola`}
        className="shrink-0 rounded-md border border-neutral-800 px-2.5 py-1.5 text-xs text-neutral-300 hover:bg-neutral-900 hover:text-white disabled:opacity-50 sm:px-3 sm:text-sm"
      >
        Quitar
      </button>
    </li>
  );
}

function DownloadSettingsCard({ initial }: { initial: DownloadSettings }) {
  const update = useUpdateDownloadSettings();
  const initialWebp = isWebpConversionEnabled(initial.downloadConversions);
  const initialQuality = webpQualityPercent(initial.downloadConversions);

  const [asCbz, setAsCbz] = useState(initial.downloadAsCbz);
  const [webpEnabled, setWebpEnabled] = useState(initialWebp);
  const [quality, setQuality] = useState(initialQuality);
  const [autoDownload, setAutoDownload] = useState(initial.autoDownloadNewChapters);
  const [saved, setSaved] = useState(false);

  const dirty =
    asCbz !== initial.downloadAsCbz ||
    webpEnabled !== initialWebp ||
    (webpEnabled && quality !== initialQuality) ||
    autoDownload !== initial.autoDownloadNewChapters;

  const recommendedActive = initial.downloadAsCbz && initialWebp;

  const saveSettings = (next: {
    downloadAsCbz: boolean;
    webpEnabled: boolean;
    quality: number;
    autoDownloadNewChapters: boolean;
  }) => {
    setSaved(false);
    update.mutate(
      {
        downloadAsCbz: next.downloadAsCbz,
        downloadConversions: buildWebpConversions(next.webpEnabled, next.quality),
        autoDownloadNewChapters: next.autoDownloadNewChapters,
      },
      {
        onSuccess: () => setSaved(true),
      },
    );
  };

  return (
    <div className="space-y-4 rounded-xl border border-neutral-900 bg-neutral-950/60 p-4 sm:p-5">
      {!recommendedActive && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-neutral-800 bg-neutral-900/50 p-3 text-sm">
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="font-medium text-neutral-100">Compresión recomendada desactivada</p>
            <p className="text-xs text-neutral-400">
              Guarda cada capítulo en un único <code className="text-neutral-300">.cbz</code> y convierte JPG/PNG a WebP
              (80 %) para ocupar ~40–70 % menos sin perder fluidez.
            </p>
          </div>
          <button
            type="button"
            disabled={update.isPending}
            onClick={() => {
              setAsCbz(true);
              setWebpEnabled(true);
              setQuality(80);
              saveSettings({
                downloadAsCbz: true,
                webpEnabled: true,
                quality: 80,
                autoDownloadNewChapters: autoDownload,
              });
            }}
            className="shrink-0 rounded-md bg-neutral-100 px-3 py-1.5 text-sm font-medium text-black hover:bg-white disabled:opacity-50"
          >
            Activar CBZ + WebP (80 %)
          </button>
        </div>
      )}

      <div className="space-y-3 text-sm">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={asCbz}
            onChange={(event) => {
              setSaved(false);
              setAsCbz(event.target.checked);
            }}
            className="mt-0.5 size-4 accent-neutral-200"
          />
          <span>
            <span className="block font-medium text-neutral-100">Guardar en formato .cbz</span>
            <span className="block text-xs text-neutral-500">
              Empaqueta cada capítulo en un archivo único (más limpio para copias y mover entre equipos).
            </span>
          </span>
        </label>

        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={webpEnabled}
            onChange={(event) => {
              setSaved(false);
              setWebpEnabled(event.target.checked);
            }}
            className="mt-0.5 size-4 accent-neutral-200"
          />
          <span>
            <span className="block font-medium text-neutral-100">Comprimir páginas JPG/PNG a WebP</span>
            <span className="block text-xs text-neutral-500">
              Ahorra ~40–70 % de espacio en el disco de la VM con lectura instantánea (usa libwebp nativo de Suwayomi).
            </span>
          </span>
        </label>

        {webpEnabled && (
          <label className="block space-y-1.5 pl-7">
            <span className="flex justify-between text-xs text-neutral-400">
              <span>Calidad WebP</span>
              <span className="tabular-nums text-neutral-200">{quality}%</span>
            </span>
            <input
              type="range"
              min={60}
              max={95}
              step={5}
              value={quality}
              onChange={(event) => {
                setSaved(false);
                setQuality(Number(event.target.value));
              }}
              className="w-full accent-neutral-200"
            />
            <span className="block text-xs text-neutral-600">
              80 % es el equilibrio ideal entre tamaño reducido y nitidez en manga.
            </span>
          </label>
        )}

        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={autoDownload}
            onChange={(event) => {
              setSaved(false);
              setAutoDownload(event.target.checked);
            }}
            className="mt-0.5 size-4 accent-neutral-200"
          />
          <span>
            <span className="block font-medium text-neutral-100">Descargar nuevos capítulos automáticamente</span>
            <span className="block text-xs text-neutral-500">
              Cuando se actualice la biblioteca, encola los capítulos nuevos para guardarlos en la VM.
            </span>
          </span>
        </label>
      </div>

      {update.isError && (
        <p role="alert" className="text-sm text-red-400">
          No se pudieron guardar los ajustes: {update.error.message}
        </p>
      )}
      {saved && !dirty && (
        <p role="status" className="text-sm text-emerald-400">
          Ajustes guardados en el servidor.
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <p className="text-xs text-neutral-600">Solo afecta a las descargas nuevas.</p>
        <button
          type="button"
          disabled={!dirty || update.isPending}
          onClick={() =>
            saveSettings({
              downloadAsCbz: asCbz,
              webpEnabled,
              quality,
              autoDownloadNewChapters: autoDownload,
            })
          }
          className="rounded-md bg-neutral-100 px-4 py-2 text-sm font-medium text-black hover:bg-white disabled:opacity-50"
        >
          {update.isPending ? 'Guardando…' : 'Guardar ajustes'}
        </button>
      </div>
    </div>
  );
}

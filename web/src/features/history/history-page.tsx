import { infiniteQueryOptions, useInfiniteQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { MangaCover } from '../../components/manga-cover';
import { ReadingHistoryDocument } from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { queryKeys } from '../../lib/query-keys';
import { type HistoryEntry, dayLabel, entryLabel, groupHistory } from './history-utils';

const PAGE_SIZE = 100;

const historyQueryOptions = () =>
  infiniteQueryOptions({
    queryKey: queryKeys.readingHistory,
    queryFn: async ({ pageParam, signal }) =>
      (await execute(ReadingHistoryDocument, { first: PAGE_SIZE, offset: pageParam }, { signal })).chapters,
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.pageInfo.hasNextPage ? pages.length * PAGE_SIZE : undefined),
    // Another device may have read something: always look again when opening the page.
    staleTime: 0,
  });

const timeFormatter = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });

/** What was read and when, on any device. */
export function HistoryPage() {
  const history = useInfiniteQuery(historyQueryOptions());
  const [now] = useState(() => new Date());
  const days = useMemo(() => groupHistory(history.data?.pages.flatMap((page) => page.nodes) ?? []), [history.data]);

  return (
    <section className="mx-auto max-w-3xl space-y-5">
      <Link to="/" className="text-sm text-neutral-400 hover:text-white">
        ← Inicio
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">Historial</h1>

      {history.isPending ? (
        <p className="text-sm text-neutral-500">Cargando…</p>
      ) : history.isError && days.length === 0 ? (
        <div className="space-y-3 py-12 text-center text-sm text-neutral-400">
          <p>No se pudo cargar el historial: {history.error.message}</p>
          <button
            type="button"
            onClick={() => void history.refetch()}
            className="rounded-md bg-neutral-800 px-4 py-2 text-neutral-100 hover:bg-neutral-700"
          >
            Reintentar
          </button>
        </div>
      ) : days.length === 0 ? (
        <p className="py-12 text-center text-sm text-neutral-500">Aquí aparecerá lo que vayas leyendo.</p>
      ) : (
        <>
          {days.map(({ day, entries }) => (
            <section key={day} aria-label={dayLabel(day, now)} className="space-y-1">
              <h2 className="text-sm font-medium text-neutral-400">{dayLabel(day, now)}</h2>
              <ul>
                {entries.map((entry) => (
                  <HistoryRow key={entry.chapter.id} entry={entry} />
                ))}
              </ul>
            </section>
          ))}
          {history.hasNextPage && (
            <div className="text-center">
              <button
                type="button"
                disabled={history.isFetchingNextPage}
                onClick={() => void history.fetchNextPage()}
                className="rounded-md bg-neutral-800 px-4 py-2 text-sm text-neutral-100 hover:bg-neutral-700 disabled:opacity-50"
              >
                {history.isFetchingNextPage
                  ? 'Cargando…'
                  : history.isFetchNextPageError
                    ? 'Error · Reintentar'
                    : 'Ver más'}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function HistoryRow({ entry }: { entry: HistoryEntry }) {
  const { chapter } = entry;
  return (
    <li className="group flex items-center gap-3 rounded-lg px-1 py-1.5 [contain-intrinsic-size:auto_5rem] [content-visibility:auto] hover:bg-neutral-900/60">
      <Link to={`/manga/${chapter.manga.id}`} aria-hidden="true" tabIndex={-1} className="w-11 shrink-0">
        <MangaCover title={chapter.manga.title} thumbnailUrl={chapter.manga.thumbnailUrl} />
      </Link>
      <div className="min-w-0 flex-1">
        <Link to={`/manga/${chapter.manga.id}`} className="block truncate text-sm font-medium hover:underline">
          {chapter.manga.title}
        </Link>
        <Link
          to={`/manga/${chapter.manga.id}/chapter/${chapter.id}`}
          className="block truncate py-0.5 text-sm text-neutral-400 hover:text-white"
        >
          {entryLabel(entry)}
        </Link>
      </div>
      <time className="shrink-0 text-xs text-neutral-500 tabular-nums">
        {timeFormatter.format(new Date(Number(chapter.lastReadAt) * 1000))}
      </time>
    </li>
  );
}

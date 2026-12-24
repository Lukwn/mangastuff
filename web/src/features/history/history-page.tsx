import { infiniteQueryOptions, useInfiniteQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { EmptyState, LoadingText } from '../../components/feedback';
import { MangaCover } from '../../components/manga-cover';
import { PageHeader } from '../../components/page-header';
import { buttonClass } from '../../components/styles';
import { ReadingHistoryDocument } from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { coverOf } from '../../lib/own-cover';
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
    <section className="space-y-7">
      <PageHeader title="Historial" />

      {history.isPending ? (
        <LoadingText>Cargando…</LoadingText>
      ) : history.isError && days.length === 0 ? (
        <EmptyState title="No se pudo cargar el historial" detail={history.error.message}>
          <button type="button" onClick={() => void history.refetch()} className={buttonClass()}>
            Reintentar
          </button>
        </EmptyState>
      ) : days.length === 0 ? (
        <EmptyState title="Aquí aparecerá lo que vayas leyendo" />
      ) : (
        <>
          {days.map(({ day, entries }) => (
            <section
              key={day}
              aria-label={dayLabel(day, now)}
              className="space-y-2 lg:grid lg:grid-cols-[minmax(12rem,26%)_minmax(0,1fr)] lg:gap-x-8 lg:space-y-0 lg:border-t-2 lg:border-fg lg:pt-6"
            >
              <h2 className="title sticky top-(--stick-top) z-10 -ms-(--edge-start) bg-ground ps-(--edge-start) pt-1 pb-3 text-[2.25rem] first-letter:uppercase lg:self-start lg:text-[4rem]">
                {dayLabel(day, now)}
              </h2>
              <ul className="-mx-2 lg:mx-0">
                {entries.map((entry) => (
                  <HistoryRow key={entry.chapter.id} entry={entry} />
                ))}
              </ul>
            </section>
          ))}
          {history.hasNextPage && (
            <button
              type="button"
              disabled={history.isFetchingNextPage}
              onClick={() => void history.fetchNextPage()}
              className={buttonClass(history.isFetchNextPageError ? 'danger' : 'secondary', 'md', 'w-full')}
            >
              {history.isFetchingNextPage ? 'Cargando…' : history.isFetchNextPageError ? 'Error · Reintentar' : 'Ver más'}
            </button>
          )}
        </>
      )}
    </section>
  );
}

function HistoryRow({ entry }: { entry: HistoryEntry }) {
  const { chapter } = entry;
  return (
    <li className="group flex items-center gap-4 border-b border-line px-2 py-2 transition-colors [contain-intrinsic-size:auto_6rem] [content-visibility:auto] hover:bg-surface">
      <Link to={`/manga/${chapter.manga.id}`} aria-hidden="true" tabIndex={-1} className="w-13 shrink-0">
        <MangaCover title={chapter.manga.title} thumbnailUrl={coverOf(chapter.manga)} />
      </Link>
      <div className="min-w-0 flex-1">
        <Link
          to={`/manga/${chapter.manga.id}`}
          className="block truncate text-[0.9375rem] font-semibold hover:text-obi"
        >
          {chapter.manga.title}
        </Link>
        <Link
          to={`/manga/${chapter.manga.id}/chapter/${chapter.id}`}
          className="block truncate py-0.5 text-sm text-muted hover:text-fg"
        >
          {entryLabel(entry)}
        </Link>
      </div>
      <time className="shrink-0 text-[0.8125rem] text-faint tabular-nums">
        {timeFormatter.format(new Date(Number(chapter.lastReadAt) * 1000))}
      </time>
    </li>
  );
}

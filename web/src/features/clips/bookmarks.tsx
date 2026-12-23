import { type UseQueryResult, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { EmptyState, ErrorBanner, LoadingText } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { MangaCover } from '../../components/manga-cover';
import { buttonClass, iconButtonClass } from '../../components/styles';
import { coverOf } from '../../lib/own-cover';
import { queryKeys } from '../../lib/query-keys';
import { type Bookmark, bookmarkLabel, bookmarkStatus, groupBookmarks } from './bookmark-utils';
import { useSetBookmark } from './clips-queries';

/** Every bookmarked chapter, by manga. */
export function Bookmarks({ query }: { query: UseQueryResult<Bookmark[]> }) {
  const queryClient = useQueryClient();
  const setBookmark = useSetBookmark();
  const [now] = useState(() => new Date());
  const groups = useMemo(() => groupBookmarks(query.data ?? []), [query.data]);

  // Rows unmarked here stay, dimmed, only while the list is on screen.
  useEffect(
    () => () => {
      queryClient.setQueryData<Bookmark[]>(queryKeys.bookmarks, (chapters) =>
        chapters?.filter((chapter) => chapter.isBookmarked),
      );
    },
    [queryClient],
  );

  if (query.isPending) return <LoadingText>Cargando marcadores…</LoadingText>;
  if (query.isError && groups.length === 0) {
    return (
      <EmptyState icon="alert" title="No se pudieron cargar los marcadores" detail={query.error.message}>
        <button type="button" onClick={() => void query.refetch()} className={buttonClass()}>
          Reintentar
        </button>
      </EmptyState>
    );
  }
  if (groups.length === 0) {
    return (
      <EmptyState
        icon="bookmark"
        title="Aún no hay marcadores"
        detail="Marca un capítulo desde la ficha del manga para tenerlo siempre a mano aquí."
      />
    );
  }

  return (
    <>
      {setBookmark.error && <ErrorBanner>No se pudo cambiar el marcador: {setBookmark.error.message}</ErrorBanner>}
      <div className="mt-8 grid grid-cols-1 items-start gap-11 min-[1100px]:grid-cols-2 min-[1100px]:gap-x-16 min-[1100px]:gap-y-14">
        {groups.map(({ manga, chapters }) => (
          <section
            key={manga.id}
            aria-label={manga.title}
            className="grid grid-cols-[5.75rem_minmax(0,1fr)] items-start gap-4 sm:grid-cols-[8.25rem_minmax(0,1fr)] sm:gap-6"
          >
            <Link to={`/manga/${manga.id}`} aria-label={`Ficha de ${manga.title}`} className="group">
              <MangaCover title={manga.title} thumbnailUrl={coverOf(manga)}>
                <span
                  aria-hidden="true"
                  className="absolute top-0 right-2 z-1 h-7.5 w-3.75 bg-obi [clip-path:polygon(0_0,100%_0,100%_100%,50%_76%,0_100%)]"
                />
              </MangaCover>
            </Link>
            <div className="min-w-0">
              <h2 className="title pb-2.5 text-[2.125rem] break-words sm:text-[3.25rem]">
                <Link to={`/manga/${manga.id}`} className="hover:text-obi">
                  {manga.title}
                </Link>
              </h2>
              <ul>
                {chapters.map((chapter) => (
                  <BookmarkRow
                    key={chapter.id}
                    chapter={chapter}
                    now={now}
                    onToggle={() => setBookmark.mutate({ chapter, isBookmarked: !chapter.isBookmarked })}
                  />
                ))}
              </ul>
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

function BookmarkRow({ chapter, now, onToggle }: { chapter: Bookmark; now: Date; onToggle: () => void }) {
  const { number, title } = bookmarkLabel(chapter);
  const status = bookmarkStatus(chapter, now);
  return (
    <li className={`flex min-h-14.5 items-center border-t border-line last:border-b ${chapter.isBookmarked ? '' : 'opacity-45'}`}>
      <Link
        to={`/manga/${chapter.manga.id}/chapter/${chapter.id}`}
        aria-label={`${chapter.name}. ${status}`}
        className={`group grid min-h-14.5 min-w-0 flex-1 items-center py-1.5 ${
          number === null ? '' : 'grid-cols-[3.875rem_minmax(0,1fr)] sm:grid-cols-[5.75rem_minmax(0,1fr)]'
        }`}
      >
        {number !== null && (
          <span
            className={`title pt-1 group-hover:text-obi ${number.length > 4 ? 'text-2xl sm:text-3xl' : 'text-4xl sm:text-[2.875rem]'}`}
          >
            {number}
          </span>
        )}
        <span className="min-w-0 text-sm leading-snug font-semibold group-hover:text-obi">
          {title && <span className="block truncate">{title}</span>}
          <span className={title ? 'block text-[0.78125rem] font-normal text-muted' : 'block'}>{status}</span>
        </span>
      </Link>
      <button
        type="button"
        onClick={onToggle}
        aria-label={chapter.isBookmarked ? `Quitar marcador de ${chapter.name}` : `Volver a marcar ${chapter.name}`}
        className={iconButtonClass('ghost', 'size-11 text-obi hover:bg-transparent hover:text-obi')}
      >
        <Icon name="bookmark" filled={chapter.isBookmarked} />
      </button>
    </li>
  );
}

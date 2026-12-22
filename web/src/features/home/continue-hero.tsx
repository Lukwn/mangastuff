import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Backdrop } from '../../components/backdrop';
import { Icon } from '../../components/icon';
import { MangaCover } from '../../components/manga-cover';
import { buttonClass } from '../../components/styles';
import { useLightFrom } from '../../lib/ambient-art';
import { relativeDay } from '../../lib/relative-day';
import { markCover } from '../../lib/view-transition';
import type { LibraryManga } from '../library/library-utils';
import { mangaChaptersQueryOptions } from '../manga/manga-queries';
import { useMangaArt } from './manga-art';

/** The manga read last, one click away from its next chapter. */
export function ContinueHero({ manga }: { manga: LibraryManga }) {
  const art = useMangaArt(manga);
  useLightFrom(manga.thumbnailUrl);
  // Same list the reader and the manga page use: it also gets them ready.
  const chapters = useQuery(mangaChaptersQueryOptions(manga.id));
  const next = chapters.data?.find((chapter) => chapter.id === manga.firstUnreadChapter?.id);
  const total = chapters.data?.length ?? 0;
  const read = total - manga.unreadCount;
  const lastReadAt = Number(manga.latestReadChapter?.lastReadAt ?? 0) * 1000;
  const page =
    next && next.lastPageRead > 0
      ? `Página ${next.lastPageRead + 1}${next.pageCount > 0 ? ` de ${next.pageCount}` : ''}`
      : null;
  const details = [
    page,
    `${manga.unreadCount} sin leer`,
    lastReadAt > 0 ? `Leído ${relativeDay(lastReadAt)}` : null,
  ].filter(Boolean);

  return (
    <section
      aria-label="Seguir con la última lectura"
      className="bleed relative isolate -mt-[calc(1.25rem+env(safe-area-inset-top))] flex min-h-[27rem] items-end sm:-mt-8 sm:min-h-[29rem] lg:min-h-[33rem]"
    >
      <Backdrop key={manga.id} cover={manga.thumbnailUrl} banner={art?.bannerImage} />
      <div className="grid w-full grid-cols-[auto_minmax(0,1fr)] items-end gap-x-4 gap-y-5 pt-28 pb-2 sm:grid-rows-[1fr_auto] sm:gap-x-8 sm:gap-y-6">
        <Link
          to={`/manga/${manga.id}`}
          onClick={markCover}
          viewTransition
          className="group w-28 rounded-cover sm:row-span-2 sm:w-44 lg:w-52"
        >
          <MangaCover
            title={manga.title}
            thumbnailUrl={art?.coverImage.extraLarge ?? manga.thumbnailUrl}
            alt={`Portada de ${manga.title}`}
            eager
          />
        </Link>
        <div className="min-w-0 space-y-3 sm:space-y-4">
          <h2 className="line-clamp-3 pb-[0.12em] wrap-anywhere text-3xl leading-[1.08] font-extrabold tracking-tight sm:text-5xl lg:text-6xl">
            {manga.title}
          </h2>
          <p className="text-sm font-medium text-soft">{details.join(' · ')}</p>
          {total > 0 && (
            <div className="flex max-w-md items-center gap-3">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
                <div className="h-full rounded-full bg-obi" style={{ width: `${(read / total) * 100}%` }} />
              </div>
              <span className="text-xs font-semibold text-soft tabular-nums">
                {read} de {total}
              </span>
            </div>
          )}
        </div>
        <div className="col-span-2 flex gap-2.5 sm:col-span-1 sm:col-start-2">
          <Link
            to={`/manga/${manga.id}/chapter/${manga.firstUnreadChapter?.id}`}
            className={buttonClass('primary', 'lg', 'min-w-0 flex-1 shrink sm:flex-none')}
          >
            <Icon name="play" filled className="size-4.5" />
            <span className="truncate">{next ? `Continuar · ${next.name}` : 'Continuar'}</span>
          </Link>
          <Link to={`/manga/${manga.id}`} className={buttonClass('glass', 'lg', 'max-sm:px-3.5')}>
            <Icon name="book" className="size-5 sm:hidden" />
            <span className="max-sm:sr-only">Ver ficha</span>
          </Link>
        </div>
      </div>
    </section>
  );
}

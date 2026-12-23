import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { InkTitle } from '../../components/ink-title';
import { buttonClass } from '../../components/styles';
import { useSharpestCover } from '../../lib/sharpest-cover';
import { markCover } from '../../lib/view-transition';
import type { LibraryManga } from '../library/library-utils';
import { chapterReference } from '../manga/chapter-label';
import { mangaChaptersQueryOptions } from '../manga/manga-queries';
import { useOpenTome } from '../reader/open-tome';
import { useMangaArt } from './manga-art';

/** Front page: the manga read last, one click away from its next page. */
export function ContinueHero({ manga }: { manga: LibraryManga }) {
  const art = useMangaArt(manga);
  const cover = useSharpestCover(manga.id, manga.thumbnailUrl, art?.coverImage.extraLarge);
  // Same list the reader and the manga page use: it also gets them ready.
  const chapters = useQuery(mangaChaptersQueryOptions(manga.id));
  const next = chapters.data?.find((chapter) => chapter.id === manga.firstUnreadChapter?.id);
  const total = chapters.data?.length ?? 0;
  const readShare = total > 0 ? ((total - manga.unreadCount) / total) * 100 : 0;
  const openTome = useOpenTome(manga);

  const page =
    next && next.lastPageRead > 0
      ? `Página ${next.lastPageRead + 1}${next.pageCount > 0 ? ` de ${next.pageCount}` : ''}. `
      : '';
  const left = manga.unreadCount === 1 ? 'Es el último que te queda.' : `Te quedan ${manga.unreadCount} capítulos.`;

  return (
    <section
      aria-label="Seguir con la última lectura"
      className="relative -mt-(--page-top) flex flex-col pb-10 md:h-[clamp(36rem,calc(100svh-7rem),50rem)] md:justify-end md:pb-14"
    >
      <Link
        to={`/manga/${manga.id}`}
        onClick={markCover}
        viewTransition
        aria-label={`Ficha de ${manga.title}`}
        className="-ms-(--edge-start) -me-(--edge-end) block h-[min(27rem,56svh)] overflow-hidden md:absolute md:inset-y-0 md:right-0 md:ms-0 md:h-auto md:w-[44vw]"
      >
        <div data-cover="" data-tome="" className="h-full bg-raised">
          {cover.src && (
            <img
              src={cover.src}
              onError={cover.onError}
              alt={`Portada de ${manga.title}`}
              className="h-full w-full object-cover object-[50%_22%]"
            />
          )}
        </div>
      </Link>

      <Link to={`/manga/${manga.id}`} tabIndex={-1} className="relative -mt-16 block w-full md:mt-0 md:w-[calc(100%+var(--edge-end)-44vw)]">
        <InkTitle as="h2" className="[--title-h:15rem] [--title-max:8.5rem] md:[--title-h:min(24rem,44svh)] md:[--title-max:min(19rem,34svh)]">
          {manga.title}
        </InkTitle>
      </Link>

      <div className="relative mt-2 md:w-[46%] md:max-w-170">
        <div className="h-1 bg-edge md:h-1.25" role="img" aria-label={`Leído el ${Math.round(readShare)} %`}>
          <div className="h-full bg-obi" style={{ width: `${readShare}%` }} />
        </div>
        <div className="mt-6 flex flex-col gap-4 md:mt-9 md:flex-row md:items-center md:gap-7">
          <Link
            to={`/manga/${manga.id}/chapter/${manga.firstUnreadChapter?.id}`}
            onClick={next && ((event) => openTome(event, next))}
            className={buttonClass('primary', 'lg')}
          >
            <span className="truncate">{next ? `Seguir por ${chapterReference(next)}` : 'Seguir'}</span>
          </Link>
          <p className="text-soft max-md:order-first">
            {page}
            {left}
          </p>
        </div>
      </div>
    </section>
  );
}

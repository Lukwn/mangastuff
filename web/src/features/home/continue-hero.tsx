import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { InkTitle } from '../../components/ink-title';
import { OneInk } from '../../components/one-ink';
import { buttonClass } from '../../components/styles';
import { crossOriginOf } from '../../lib/cross-origin';
import { useSharpestCover } from '../../lib/sharpest-cover';
import { markCover } from '../../lib/view-transition';
import type { LibraryManga } from '../library/library-utils';
import { chapterReference } from '../manga/chapter-label';
import { mangaChaptersQueryOptions } from '../manga/manga-queries';
import { useOpenTome } from '../reader/open-tome';
import { useMangaArt } from './manga-art';

// Shared with the skeleton, which must take exactly the same room.
const SECTION =
  'relative -mt-(--page-top) flex flex-col pb-10 md:h-[clamp(36rem,calc(100svh-7rem),50rem)] md:justify-end md:pb-14';
const ART =
  '-ms-(--edge-start) -me-(--edge-end) block h-[min(27rem,56svh)] overflow-hidden md:absolute md:inset-y-0 md:right-0 md:ms-0 md:h-auto md:w-[44vw]';
const TITLE = 'relative -mt-16 block w-full md:mt-0 md:w-[calc(100%+var(--edge-end)-44vw)]';
const DETAILS = 'relative mt-2 md:w-[46%] md:max-w-170';
const BAR = 'h-1 md:h-1.25';
const ACTIONS = 'mt-6 flex flex-col gap-4 md:mt-9 md:flex-row md:items-center md:gap-7';
const APPEAR = 'transition-opacity duration-300 starting:opacity-0';

/** Holds the room of the front page while the library loads. */
export function ContinueHeroSkeleton() {
  return (
    <section aria-busy="true" className={SECTION}>
      <p className="sr-only">Cargando tu biblioteca…</p>
      <div className={ART}>
        <div className="h-full bg-raised" />
      </div>
      {/* As tall as the largest title gets on a phone. */}
      <div className={`${TITLE} h-60`} />
      <div className={DETAILS}>
        <div className={BAR} />
        <div className={ACTIONS}>
          <div className="h-14" />
          <p className="invisible max-md:order-first">&nbsp;</p>
        </div>
      </div>
    </section>
  );
}

/** Front page: the manga read last, one click away from its next page. */
export function ContinueHero({ manga }: { manga: LibraryManga }) {
  const art = useMangaArt(manga);
  const cover = useSharpestCover(manga, art?.coverImage.extraLarge);
  // Same list the reader and the manga page use: it also gets them ready.
  const chapters = useQuery(mangaChaptersQueryOptions(manga.id));
  const next = chapters.data?.find((chapter) => chapter.id === manga.firstUnreadChapter?.id);
  const total = chapters.data?.length ?? 0;
  const readShare = total > 0 ? ((total - manga.unreadCount) / total) * 100 : 0;
  const openTome = useOpenTome(manga);

  // The cover fades in once it has arrived; one already in cache is there from the start.
  const [loadedSrc, setLoadedSrc] = useState<string>();
  const showIfComplete = useCallback(
    (image: HTMLImageElement | null) => {
      if (image?.complete) setLoadedSrc(cover.src);
    },
    [cover.src],
  );

  const page =
    next && next.lastPageRead > 0
      ? `Página ${next.lastPageRead + 1}${next.pageCount > 0 ? ` de ${next.pageCount}` : ''}. `
      : '';
  const left = manga.unreadCount === 1 ? 'Es el último que te queda.' : `Te quedan ${manga.unreadCount} capítulos.`;

  return (
    <section aria-label="Seguir con la última lectura" className={SECTION}>
      {/* First, so that the cover and the title go over it. */}
      <OneInk
        cover={cover.src}
        position="50% 42%"
        className="absolute top-0 left-0 -ms-(--edge-start) h-[62%] w-[56vw] max-md:hidden"
      />
      <Link
        to={`/manga/${manga.id}`}
        onClick={markCover}
        viewTransition
        aria-label={`Ficha de ${manga.title}`}
        className={ART}
      >
        <div data-cover="" data-tome="" className="h-full bg-raised">
          {cover.src && (
            <img
              ref={showIfComplete}
              crossOrigin={crossOriginOf(cover.src)}
              src={cover.src}
              onLoad={() => setLoadedSrc(cover.src)}
              onError={() => {
                setLoadedSrc(cover.src);
                cover.onError();
              }}
              alt={`Portada de ${manga.title}`}
              className={`h-full w-full object-cover object-[50%_22%] transition-opacity duration-300 ${
                loadedSrc === cover.src ? 'opacity-100' : 'opacity-0'
              }`}
            />
          )}
        </div>
      </Link>

      <Link to={`/manga/${manga.id}`} tabIndex={-1} className={`${TITLE} ${APPEAR}`}>
        <InkTitle as="h2" className="[--title-h:15rem] [--title-max:8.5rem] md:[--title-h:min(24rem,44svh)] md:[--title-max:min(19rem,34svh)]">
          {manga.title}
        </InkTitle>
      </Link>

      <div className={`${DETAILS} ${APPEAR}`}>
        <div className={`${BAR} bg-edge`} role="img" aria-label={`Leído el ${Math.round(readShare)} %`}>
          <div className="h-full bg-obi" style={{ width: `${readShare}%` }} />
        </div>
        <div className={ACTIONS}>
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

import { useQuery } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { Link } from 'react-router';
import { InkTitle } from '../../components/ink-title';
import { buttonClass } from '../../components/styles';
import { crossOriginOf } from '../../lib/cross-origin';
import { readFrontPage } from '../../lib/front-page';
import { useSharpestCover } from '../../lib/sharpest-cover';
import { useMediaQuery } from '../../lib/use-media-query';
import { markCover } from '../../lib/view-transition';
import type { LibraryManga } from '../library/library-utils';
import { chapterNumber, chapterReference } from '../manga/chapter-label';
import { mangaChaptersQueryOptions } from '../manga/manga-queries';
import { useOpenTome } from '../reader/open-tome';
import { FrontVolumesStrip } from './front-volumes-strip';
import { useFrontPage } from './use-front-page';

/** From here up the front page has its wide layouts; phones keep the cover on top. */
const WIDE = '(min-width: 48rem)';

// Two layouts: a strip across the page (the wide illustration or, without one, the covers of the
// volumes), or the whole cover (the only one on phones).
// The skeleton shares them, as it must take exactly the same room.
const COVER_TEXT = 'md:w-[calc(100%+var(--edge-end)-var(--ch)*2/3-var(--gutter))]';
const BLEED = '-ms-(--edge-start) -me-(--edge-end)';

const COVER_LAYOUT = {
  // --ch is the height of the page and of the 2:3 cover, which the text has to leave free.
  section:
    'relative -mt-(--page-top) flex flex-col pb-10 md:h-(--ch) md:justify-end md:pb-14 md:[--ch:min(clamp(36rem,calc(100svh-7rem),50rem),72vw)]',
  art: `${BLEED} block h-[min(27rem,56svh)] overflow-hidden md:absolute md:inset-y-0 md:right-0 md:ms-0 md:h-auto md:w-[calc(var(--ch)*2/3)]`,
  title: `relative -mt-16 w-full md:mt-0 ${COVER_TEXT}`,
  plainTitle: 'block',
  // The number goes above the title, and beside it where there is width to spare.
  numberedTitle:
    'block md:grid md:grid-cols-1 min-[106.25rem]:grid-cols-[minmax(0,1fr)_auto] min-[106.25rem]:items-baseline-last min-[106.25rem]:gap-x-12',
  // What the bar, the button, the bar of the site and (above it) the number leave free; the
  // factor is for what the title takes over its own size.
  heading:
    '[--title-h:15rem] [--title-max:8.5rem] md:[--title-h:calc((var(--ch)-24.5rem)*0.83)] md:[--title-max:var(--title-h)] min-[106.25rem]:[--title-h:calc((var(--ch)-18rem)*0.83)]',
  number:
    'max-md:hidden md:order-first md:text-[min(8.5rem,16svh,13vw)] md:leading-[0.8] min-[106.25rem]:order-none min-[106.25rem]:text-[22rem] min-[106.25rem]:leading-[0.88]',
  details: `relative mt-2 ${COVER_TEXT}`,
  bar: 'h-1 md:mt-[min(3.25rem,4.4svh)] md:h-1.25',
  actions: 'mt-6 flex flex-col gap-4 md:mt-[min(2.25rem,3.4svh)] md:flex-row md:items-center md:gap-7',
};

const BANNER_LAYOUT: typeof COVER_LAYOUT = {
  section: 'relative -mt-(--page-top) flex flex-col pt-(--stick-top)',
  art: `${BLEED} block aspect-[1900/400] max-h-[60svh] overflow-hidden`,
  // First on screen, though it comes after the art in the page.
  title: 'relative order-first py-[min(2.5rem,3svh)]',
  plainTitle: 'block',
  numberedTitle: 'grid grid-cols-[minmax(0,1fr)_auto] items-baseline-last gap-x-12',
  heading: '[--title-h:clamp(9rem,15vw,22rem)] [--title-max:clamp(8rem,13.5vw,21rem)]',
  number: 'text-[clamp(8rem,12.5vw,19rem)]',
  details: 'relative',
  bar: `${BLEED} h-1.5`,
  actions: 'flex items-center gap-7 pt-[1.6rem] pb-[1.9rem]',
};

const APPEAR = 'transition-opacity duration-300 starting:opacity-0';

/** Holds the room of the front page while the library loads. */
export function ContinueHeroSkeleton() {
  const wide = useMediaQuery(WIDE);
  // The last front page tells which layout is most likely to come.
  const last = readFrontPage();
  const banner = wide && !(last && last.banner === null && !last.volumes);
  const layout = banner ? BANNER_LAYOUT : COVER_LAYOUT;

  return (
    <section aria-busy="true" className={layout.section}>
      <p className="sr-only">Cargando tu biblioteca…</p>
      <div className={layout.art}>
        <div className="h-full bg-raised" />
      </div>
      <div className={layout.title}>
        {/* A title of one line at its largest on a banner; the largest it gets on a phone otherwise. */}
        <div className={banner ? 'h-[calc(clamp(8rem,13.5vw,21rem)*1.2)]' : 'h-60'} />
      </div>
      <div className={layout.details}>
        <div className={layout.bar} />
        <div className={layout.actions}>
          <div className="h-14" />
          <p className="invisible max-md:order-first">&nbsp;</p>
        </div>
      </div>
    </section>
  );
}

/** Front page: the manga read last, one click away from its next page. */
export function ContinueHero({ manga }: { manga: LibraryManga }) {
  const wide = useMediaQuery(WIDE);
  // Same list the reader and the manga page use: it also gets them ready.
  const chapters = useQuery(mangaChaptersQueryOptions(manga.id));
  const { front, art, onError } = useFrontPage(manga, { chapters: chapters.data, failed: chapters.isError, wide });
  const cover = useSharpestCover(manga, art?.coverImage.extraLarge);
  const next =
    chapters.data?.find((chapter) => chapter.id === manga.firstUnreadChapter?.id) ?? manga.firstUnreadChapter;
  const total = chapters.data?.length ?? 0;
  const readShare = total > 0 ? ((total - manga.unreadCount) / total) * 100 : 0;
  const openTome = useOpenTome(manga);

  const banner = wide && front?.kind === 'banner' ? front.url : null;
  const strip = wide && front?.kind === 'volumes';
  const volumes = wide && front?.kind === 'volumes' ? front.volumes : undefined;
  const across = banner !== null || strip;
  const litRef = useRef<HTMLImageElement>(null);
  // The illustration fades in once it has arrived; one already in cache is there from the start.
  const source = banner ?? cover.src;
  const [loadedSrc, setLoadedSrc] = useState<string>();
  const showIfComplete = useCallback(
    (image: HTMLImageElement | null) => {
      if (image?.complete) setLoadedSrc(source);
    },
    [source],
  );

  if (wide && front === undefined) return <ContinueHeroSkeleton />;

  const layout = across ? BANNER_LAYOUT : COVER_LAYOUT;
  const number = wide && next ? chapterNumber(next) : null;
  const reference = next ? `Seguir por ${chapterReference(next)}` : 'Seguir';
  const fade = `transition-opacity duration-300 ${loadedSrc === source ? 'opacity-100' : 'opacity-0'}`;
  const page =
    next && next.lastPageRead > 0
      ? `Página ${next.lastPageRead + 1}${next.pageCount > 0 ? ` de ${next.pageCount}` : ''}. `
      : '';
  const left = manga.unreadCount === 1 ? 'Es el último que te queda.' : `Te quedan ${manga.unreadCount} capítulos.`;

  // Without a cover on the page, the tome has to be told which one it is.
  const tome = () => {
    const lit = volumes?.covers.find((item) => Number(item.volume) === Number(volumes.current));
    if (lit) return { cover: lit.url, art: litRef.current };
    return across && cover.src ? { cover: cover.src, art: null } : undefined;
  };

  return (
    <section aria-label="Seguir con la última lectura" className={layout.section}>
      {/* First, so that the title goes over the cover. */}
      <Link
        to={`/manga/${manga.id}`}
        // The manga page starts from its cover, which would travel over this same strip.
        onClick={across ? undefined : markCover}
        viewTransition={!across}
        aria-label={`Ficha de ${manga.title}`}
        className={layout.art}
      >
        {/* The tome opens from a cover, never from the whole strip. */}
        <div data-cover={across ? undefined : ''} data-tome={across ? undefined : ''} className="h-full bg-raised">
          {strip ? (
            volumes && <FrontVolumesStrip volumes={volumes} onError={onError} currentRef={litRef} />
          ) : banner ? (
            // The keys keep them apart: one element going from the cover to the banner would ask
            // for the banner with the `crossOrigin` of the cover, and be refused.
            <img
              key="banner"
              ref={showIfComplete}
              src={banner}
              onLoad={() => setLoadedSrc(banner)}
              onError={onError}
              alt=""
              className={`h-full w-full object-cover ${fade}`}
            />
          ) : (
            cover.src && (
              <img
                key="cover"
                ref={showIfComplete}
                crossOrigin={crossOriginOf(cover.src)}
                src={cover.src}
                onLoad={() => setLoadedSrc(cover.src)}
                onError={() => {
                  setLoadedSrc(cover.src);
                  cover.onError();
                }}
                alt={`Portada de ${manga.title}`}
                className={`h-full w-full object-cover object-[50%_22%] ${fade}`}
              />
            )
          )}
        </div>
      </Link>

      <Link
        to={`/manga/${manga.id}`}
        tabIndex={-1}
        className={`${layout.title} ${number === null ? layout.plainTitle : layout.numberedTitle} ${APPEAR}`}
      >
        <InkTitle as="h2" className={layout.heading}>
          {manga.title}
        </InkTitle>
        {number !== null && (
          <span className={`title text-obi ${layout.number}`}>
            <span className="sr-only">Capítulo </span>
            {number}
          </span>
        )}
      </Link>

      <div className={`${layout.details} ${APPEAR}`}>
        <div className={`${layout.bar} bg-edge`} role="img" aria-label={`Leído el ${Math.round(readShare)} %`}>
          <div className="h-full bg-obi" style={{ width: `${readShare}%` }} />
        </div>
        <div className={layout.actions}>
          <Link
            to={`/manga/${manga.id}/chapter/${manga.firstUnreadChapter?.id}`}
            onClick={next ? (event) => openTome(event, next, tome()) : undefined}
            className={buttonClass('primary', 'lg')}
          >
            <span className="truncate">{number !== null ? 'Seguir leyendo' : reference}</span>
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

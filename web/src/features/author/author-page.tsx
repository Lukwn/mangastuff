import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { ArtPage } from '../../components/art-page';
import { CoverGridSkeleton, ErrorBanner } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { InkTitle } from '../../components/ink-title';
import { OneInk } from '../../components/one-ink';
import { SectionTitle } from '../../components/page-header';
import { COVER_GRID, buttonClass, chipClass } from '../../components/styles';
import { coverOf } from '../../lib/own-cover';
import type { DiscoverMedia } from '../home/anilist-client';
import { DiscoverPreviewDialog } from '../home/discover-preview-dialog';
import { DiscoverCard } from '../home/discover-shelf';
import { buildLibraryIndex, findInLibrary } from '../home/home-utils';
import { aniListIdQueryOptions } from '../home/recommendation-queries';
import { libraryMangasQueryOptions } from '../library/library-queries';
import { type LibraryManga, lastReadAt } from '../library/library-utils';
import { MangaCard } from '../library/manga-card';
import { chapterNumber } from '../manga/chapter-label';
import { mangaQueryOptions } from '../manga/manga-queries';
import { mangaStaffQueryOptions, staffQueryOptions } from './author-queries';
import { creatorsOf, indexOfNamed, worksOf } from './authors';

/** Which creator is shown. */
const ID_PARAM = 'id';
/** Larger than the rest of the covers: these are one's own. */
const LIBRARY_GRID = 'grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] sm:gap-x-5 sm:gap-y-7';

function progressNote(manga: LibraryManga): string {
  if (manga.unreadCount === 0) return 'Leído';
  const reached = chapterNumber({ chapterNumber: manga.latestReadChapter?.chapterNumber ?? -1 });
  return reached === null ? 'Sin empezar' : `Vas por el ${reached}`;
}

/** Everything an author has made: first what the library has, then the rest, from AniList. */
export function AuthorPage() {
  const mangaId = Number(useParams().mangaId);
  if (!Number.isInteger(mangaId)) {
    return <ArtPage title="Ruta de manga no válida" />;
  }
  return <Author key={mangaId} mangaId={mangaId} />;
}

function Author({ mangaId }: { mangaId: number }) {
  const queryClient = useQueryClient();
  const state = useLocation().state as { author?: unknown } | null;
  const tapped = typeof state?.author === 'string' ? state.author : undefined;
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<DiscoverMedia | null>(null);

  const manga = useQuery(mangaQueryOptions(mangaId));
  const mediaId = useQuery(
    aniListIdQueryOptions(queryClient, manga.data ?? { id: mangaId, title: '', meta: [] }, Boolean(manga.data)),
  );
  const staff = useQuery(mangaStaffQueryOptions(mediaId.data ?? 0, Boolean(mediaId.data)));
  /** Undefined while loading; empty if AniList has nobody for the manga. */
  const creators = useMemo(
    () => (mediaId.data === null ? [] : staff.data && creatorsOf(staff.data)),
    [mediaId.data, staff.data],
  );
  const creator =
    creators?.find((item) => String(item.id) === params.get(ID_PARAM)) ?? creators?.[indexOfNamed(creators, tapped)];
  const author = useQuery(staffQueryOptions(creator?.id ?? 0, Boolean(creator)));
  const library = useQuery(libraryMangasQueryOptions());
  const libraryIndex = useMemo(() => buildLibraryIndex(library.data ?? []), [library.data]);

  // AniList may not know yet that the manga of this page is one of the library's.
  const current = library.data?.find((item) => item.id === mangaId);
  const owned = (media: DiscoverMedia) =>
    (media.id === mediaId.data ? current : undefined) ?? findInLibrary(media, libraryIndex);

  const works = author.data && library.data ? worksOf(author.data.works, (media) => Boolean(owned(media))) : undefined;
  const mine = [...new Set((works ?? []).flatMap((work) => owned(work.media) ?? []))].sort(
    (a, b) => lastReadAt(b) - lastReadAt(a) || a.title.toLowerCase().localeCompare(b.title.toLowerCase()),
  );
  const rest = (works ?? []).filter((work) => !owned(work.media));

  const failed = [manga, mediaId, staff, author, library].filter((query) => query.isError && query.data === undefined);
  const retry = () => failed.forEach((query) => void query.refetch());
  const unknown = creators?.length === 0;
  const loading = failed.length === 0 && !unknown && !works;

  const name = author.data?.staff.name.full ?? creator?.name.full ?? tapped ?? manga.data?.author ?? undefined;
  const searchName = name ?? manga.data?.artist ?? manga.data?.title;
  const native = author.data?.staff.name.native ?? creator?.name.native;
  const since = author.data?.staff.yearsActive?.[0];

  // The most popular one with a banner; without the author, the manga it came from.
  const banner = works?.find((work) => work.media.bannerImage)?.media.bannerImage;
  const top = works?.[0]?.media.coverImage;
  const cover = top ? (top.extraLarge ?? top.large) : !loading && manga.data ? coverOf(manga.data) : null;
  // `mine` starts with the one read last.
  const inked = mine[0] ?? manga.data;

  const searchLink = searchName && (
    <Link to={`/browse/search?q=${encodeURIComponent(searchName)}`} className={buttonClass()}>
      <Icon name="search" className="size-4.5 shrink-0" />
      <span className="truncate">Buscar «{searchName}» en las fuentes</span>
    </Link>
  );

  return (
    <div className="space-y-12 sm:space-y-16">
      <header className="relative -mt-(--page-top)">
        <div className="-ms-(--edge-start) -me-(--edge-end) relative h-[min(24rem,50svh)] overflow-hidden md:h-[clamp(20rem,50svh,34rem)]">
          {banner ? (
            <img src={banner} alt="" className="h-full w-full object-cover object-[50%_25%]" />
          ) : (
            <>
              {!loading && inked && (
                <OneInk
                  cover={coverOf(inked)}
                  position="50% 27%"
                  zoom={1.25}
                  className="absolute inset-y-0 left-0 w-[56vw] max-md:hidden"
                />
              )}
              <div className={`absolute inset-y-0 right-0 w-full md:w-[44vw] ${loading ? 'skeleton' : ''}`}>
                {cover && <img src={cover} alt="" className="h-full w-full object-cover object-[50%_22%]" />}
              </div>
            </>
          )}
        </div>
        <Link
          to={`/manga/${mangaId}`}
          className={buttonClass('ink', 'sm', 'absolute top-[calc(env(safe-area-inset-top)+0.75rem)] right-0')}
        >
          <Icon name="back" className="size-4" />
          Volver al manga
        </Link>

        {name ? (
          <InkTitle className="relative -mt-16 w-full [--title-h:17rem] [--title-max:9rem] md:-mt-[min(8vw,7rem,12svh)] md:w-[92%] md:[--title-h:min(27rem,46svh)] md:[--title-max:min(24vw,23rem,36svh)]">
            {name}
          </InkTitle>
        ) : (
          failed.length === 0 && <div className="skeleton relative mt-6 h-24 w-2/3 md:h-48" />
        )}

        <div className="mt-3 space-y-1 md:mt-5">
          {native && <p className="text-lg text-soft wrap-anywhere">{native}</p>}
          {works ? (
            <>
              <p className="font-semibold">
                {works.length === 1 ? '1 obra' : `${works.length} obras`}
                {mine.length > 0 && `, ${mine.length} en tu biblioteca`}
              </p>
              {since !== undefined && <p className="text-muted">En activo desde {since}</p>}
            </>
          ) : (
            loading && (
              <>
                <div className="skeleton h-6 w-52" />
                <div className="skeleton h-6 w-44" />
              </>
            )
          )}
        </div>

        {creators && creators.length > 1 && (
          <div role="group" aria-label="Autores" className="mt-5 flex flex-wrap gap-x-4 gap-y-2">
            {creators.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={item.id === creator?.id}
                onClick={() =>
                  setParams({ [ID_PARAM]: String(item.id) }, { replace: true, preventScrollReset: true, state })
                }
                className={`${chipClass(item.id === creator?.id)} max-w-full`}
              >
                <span className="truncate">{item.name.full ?? item.name.native}</span>
              </button>
            ))}
          </div>
        )}
      </header>

      {failed.length > 0 ? (
        <div className="space-y-4">
          <ErrorBanner onRetry={retry}>No se pudo cargar el autor: {failed[0]!.error?.message}</ErrorBanner>
          {searchLink}
        </div>
      ) : unknown || works?.length === 0 ? (
        <div className="space-y-4">
          <p className="text-muted">
            {unknown ? 'AniList no tiene fichado a este autor.' : 'AniList no tiene obras suyas que enseñar.'}
          </p>
          {searchLink}
        </div>
      ) : !works ? (
        <div className="space-y-6">
          <div className="skeleton h-9 w-64 sm:h-12" />
          <CoverGridSkeleton label="Cargando obras" />
        </div>
      ) : (
        <>
          {mine.length > 0 && (
            <section aria-labelledby="author-library" className="space-y-6">
              <SectionTitle id="author-library">En tu biblioteca</SectionTitle>
              <ul className={LIBRARY_GRID}>
                {mine.map((item) => (
                  <li key={item.id} className="min-w-0">
                    <MangaCard manga={item} note={progressNote(item)} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {rest.length > 0 && (
            <section aria-labelledby="author-discover" className="space-y-6">
              <SectionTitle id="author-discover">Por descubrir</SectionTitle>
              <ul className={COVER_GRID}>
                {rest.map(({ media, role }) => (
                  <li key={media.id} className="min-w-0">
                    <DiscoverCard
                      media={media}
                      showOriginBadge={false}
                      inLibrary={false}
                      note={[media.startDate?.year, role].filter(Boolean).join(' · ') || undefined}
                      onSelect={setSelected}
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {selected && (
        <DiscoverPreviewDialog
          key={selected.id}
          media={selected}
          libraryMatch={owned(selected)}
          onSelectMedia={setSelected}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}

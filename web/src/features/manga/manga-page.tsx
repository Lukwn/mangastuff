import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';
import { Link, useParams } from 'react-router';
import { ArtPage } from '../../components/art-page';
import { EmptyState, ErrorBanner, LoadingText } from '../../components/feedback';
import { buttonClass } from '../../components/styles';
import { COVER_TRANSITION } from '../../lib/view-transition';
import { isSeriesFinished } from '../ending/series-ending';
import { ChapterList } from './chapter-list';
import { fetchNeed, needsInitialFetch, readTarget, readingProgress } from './chapter-utils';
import { MangaHeader } from './manga-header';
import { mangaChaptersQueryOptions, mangaQueryOptions, useFetchMangaAndChapters } from './manga-queries';
import { SimilarMangas } from './similar-mangas';

export function MangaPage() {
  const params = useParams();
  const mangaId = Number(params.mangaId);
  if (!Number.isInteger(mangaId)) {
    return <ArtPage title="Ruta de manga no válida" />;
  }
  // Keyed: the one-shot automatic fetch belongs to one manga.
  return <MangaDetails key={mangaId} mangaId={mangaId} />;
}

function MangaDetails({ mangaId }: { mangaId: number }) {
  const manga = useQuery(mangaQueryOptions(mangaId));
  const chapters = useQuery(mangaChaptersQueryOptions(mangaId));
  const remote = useFetchMangaAndChapters(mangaId);
  const { mutate: fetchRemote } = remote;

  // Cache first. Scrape the source only when it has never been fetched (required) or
  // the chapter list is older than a day (stale, in the background) — once per visit.
  const autoFetched = useRef(false);
  useEffect(() => {
    if (autoFetched.current || !manga.data || !chapters.data) return;
    autoFetched.current = true;
    if (fetchNeed(manga.data, chapters.data.length, Date.now() / 1000) !== 'fresh') fetchRemote();
  }, [manga.data, chapters.data, fetchRemote]);
  const initialFetch = manga.data && chapters.data ? needsInitialFetch(manga.data, chapters.data.length) : false;

  const target = useMemo(
    () => (manga.data && chapters.data ? readTarget(manga.data, chapters.data) : null),
    [manga.data, chapters.data],
  );

  if (manga.error) {
    return (
      <EmptyState title="No se pudo cargar el manga" detail={manga.error.message}>
        <button type="button" onClick={() => void manga.refetch()} className={buttonClass('primary')}>
          Reintentar
        </button>
        <Link to="/library" className={buttonClass()}>
          Volver a la biblioteca
        </Link>
      </EmptyState>
    );
  }

  if (!manga.data) {
    return (
      <div className="-mt-(--page-top)" aria-busy="true" aria-label="Cargando manga">
        <div className="-ms-(--edge-start) -me-(--edge-end) h-[min(24rem,50svh)] md:h-[clamp(20rem,50svh,34rem)]">
          <div className="skeleton ml-auto h-full md:w-[44vw]" style={{ viewTransitionName: COVER_TRANSITION }} />
        </div>
        <div className="skeleton relative mt-6 h-24 w-2/3 md:h-48" />
        <div className="skeleton mt-8 h-14 w-52" />
      </div>
    );
  }

  // Nothing cached yet: show the fetch state (also on the render before the effect fires)
  // instead of a misleading "no chapters"; after a failed fetch, show the error banner.
  const blockingFetch = initialFetch && (remote.isPending || remote.isIdle);

  return (
    <div className="space-y-16 sm:space-y-24">
      <MangaHeader
        manga={manga.data}
        readTarget={target}
        progress={chapters.data ? readingProgress(chapters.data) : null}
        refreshing={remote.isPending}
        onRefresh={() => fetchRemote()}
        finished={chapters.data !== undefined && isSeriesFinished(manga.data, chapters.data)}
      />

      {remote.isError && (
        <ErrorBanner onRetry={() => fetchRemote()}>
          No se pudo actualizar desde la fuente: {remote.error.message}
        </ErrorBanner>
      )}

      {chapters.error ? (
        <ErrorBanner onRetry={() => void chapters.refetch()}>
          No se pudieron cargar los capítulos: {chapters.error.message}
        </ErrorBanner>
      ) : !chapters.data || blockingFetch ? (
        <div className="flex justify-center py-16">
          <LoadingText>{blockingFetch ? 'Obteniendo capítulos de la fuente…' : 'Cargando capítulos…'}</LoadingText>
        </div>
      ) : (
        <ChapterList manga={manga.data} chapters={chapters.data} nextChapterId={target?.chapter.id} />
      )}

      <SimilarMangas manga={manga.data} />
    </div>
  );
}

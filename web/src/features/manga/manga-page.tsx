import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect, useMemo, useRef } from 'react';
import { Link, useParams } from 'react-router';
import { ChapterList } from './chapter-list';
import { fetchNeed, needsInitialFetch, readTarget } from './chapter-utils';
import { MangaHeader } from './manga-header';
import { mangaChaptersQueryOptions, mangaQueryOptions, useFetchMangaAndChapters } from './manga-queries';
import { SimilarMangas } from './similar-mangas';

export function MangaPage() {
  const params = useParams();
  const mangaId = Number(params.mangaId);
  if (!Number.isInteger(mangaId)) {
    return <Message>Ruta de manga no válida.</Message>;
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
      <Message>
        <p>No se pudo cargar el manga.</p>
        <p className="text-xs text-neutral-600">{manga.error.message}</p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void manga.refetch()}
            className="rounded-md bg-neutral-800 px-4 py-2 text-neutral-100 hover:bg-neutral-700"
          >
            Reintentar
          </button>
          <Link to="/library" className="rounded-md px-4 py-2 text-neutral-300 hover:bg-neutral-900">
            Volver a la biblioteca
          </Link>
        </div>
      </Message>
    );
  }

  if (!manga.data) {
    return (
      <div className="flex animate-pulse flex-col gap-5 sm:flex-row" aria-busy="true" aria-label="Cargando manga">
        <div className="mx-auto aspect-[2/3] w-40 rounded-lg bg-neutral-900 sm:mx-0 sm:w-48" />
        <div className="flex-1 space-y-3">
          <div className="h-8 w-2/3 rounded bg-neutral-900" />
          <div className="h-4 w-1/3 rounded bg-neutral-900" />
          <div className="h-20 rounded bg-neutral-900" />
        </div>
      </div>
    );
  }

  // Nothing cached yet: show the fetch state (also on the render before the effect fires)
  // instead of a misleading "no chapters"; after a failed fetch, show the error banner.
  const blockingFetch = initialFetch && (remote.isPending || remote.isIdle);

  return (
    <div className="space-y-8">
      <MangaHeader
        manga={manga.data}
        readTarget={target}
        refreshing={remote.isPending}
        onRefresh={() => fetchRemote()}
      />

      {remote.isError && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-red-900/60 bg-red-950/30 px-4 py-3 text-sm text-red-300">
          <span className="mr-auto">No se pudo actualizar desde la fuente: {remote.error.message}</span>
          <button
            type="button"
            onClick={() => fetchRemote()}
            className="rounded-md bg-neutral-800 px-3 py-1.5 text-neutral-100 hover:bg-neutral-700"
          >
            Reintentar
          </button>
        </div>
      )}

      <SimilarMangas manga={manga.data} />

      {chapters.error ? (
        <Message>
          <p>No se pudieron cargar los capítulos.</p>
          <button
            type="button"
            onClick={() => void chapters.refetch()}
            className="rounded-md bg-neutral-800 px-4 py-2 text-neutral-100 hover:bg-neutral-700"
          >
            Reintentar
          </button>
        </Message>
      ) : !chapters.data || blockingFetch ? (
        <Message>{blockingFetch ? 'Obteniendo capítulos de la fuente…' : 'Cargando capítulos…'}</Message>
      ) : (
        <ChapterList mangaId={mangaId} chapters={chapters.data} nextChapterId={target?.chapter.id} />
      )}
    </div>
  );
}

function Message({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 py-16 text-center text-sm text-neutral-400">{children}</div>
  );
}

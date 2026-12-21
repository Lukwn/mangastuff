import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import type { ChapterListItemFragment } from '../../graphql/generated/graphql';
import {
  chapterPagesQueryOptions,
  chapterQueryOptions,
  findAdjacentChapters,
  mangaChaptersQueryOptions,
} from './reader-queries';
import { isStartAtEndState } from './reader-location';
import { ReaderSession } from './reader-session';

export function ReaderPage() {
  const params = useParams();
  const location = useLocation();
  const mangaId = Number(params.mangaId);
  const chapterId = Number(params.chapterId);
  const validIds = Number.isInteger(mangaId) && Number.isInteger(chapterId);

  const chapterQuery = useQuery({ ...chapterQueryOptions(chapterId), enabled: validIds });
  const pagesQuery = useQuery({ ...chapterPagesQueryOptions(chapterId), enabled: validIds });
  // Only needed for previous/next navigation: never blocks reading.
  const chaptersQuery = useQuery({ ...mangaChaptersQueryOptions(mangaId), enabled: validIds });

  if (!validIds) {
    return <ReaderStatus mangaId={null}>Ruta de capítulo no válida.</ReaderStatus>;
  }

  const failed = chapterQuery.error ?? pagesQuery.error;
  if (failed) {
    return (
      <ReaderStatus mangaId={mangaId}>
        <p>No se pudo abrir el capítulo.</p>
        <p className="max-w-md text-xs text-neutral-600">{failed.message}</p>
        <button
          type="button"
          onClick={() => {
            void chapterQuery.refetch();
            void pagesQuery.refetch();
          }}
          className="rounded-md bg-neutral-800 px-4 py-2 text-neutral-100 hover:bg-neutral-700"
        >
          Reintentar
        </button>
      </ReaderStatus>
    );
  }

  if (!chapterQuery.data || !pagesQuery.data) {
    return (
      <ReaderStatus mangaId={mangaId}>
        {chapterQuery.data ? 'Obteniendo páginas…' : 'Cargando capítulo…'}
      </ReaderStatus>
    );
  }

  const chapter = chapterQuery.data;
  const adjacent = chaptersQuery.data
    ? findAdjacentChapters(chaptersQuery.data, chapter)
    : { previous: undefined, next: undefined };

  return (
    <ReaderSession
      key={chapter.id}
      mangaId={mangaId}
      mangaTitle={chapter.manga.title}
      chapter={chapter}
      pages={pagesQuery.data}
      adjacent={adjacent}
      chapters={chaptersQuery.data ?? NO_CHAPTERS}
      startAtEnd={isStartAtEndState(location.state)}
    />
  );
}

const NO_CHAPTERS: readonly ChapterListItemFragment[] = [];

function ReaderStatus({ mangaId, children }: { mangaId: number | null; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-black p-6 text-center text-sm text-neutral-400">
      {children}
      <Link to={mangaId === null ? '/' : `/manga/${mangaId}`} className="text-neutral-500 underline hover:text-white">
        Volver
      </Link>
    </div>
  );
}

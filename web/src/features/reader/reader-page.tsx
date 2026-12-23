import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { LoadingText } from '../../components/feedback';
import { buttonClass } from '../../components/styles';
import type { ChapterListItemFragment } from '../../graphql/generated/graphql';
import {
  chapterPagesQueryOptions,
  chapterQueryOptions,
  findAdjacentChapters,
  mangaChaptersQueryOptions,
} from './reader-queries';
import { useIssue } from '../issue/issue-queries';
import { placeIn } from '../issue/weekly-issue';
import { mangaQueryOptions } from '../manga/manga-queries';
import { applyPending, pendingEntry } from './pending-progress';
import { isStartAtEndState, issueFromState, pageFromState } from './reader-location';
import { type ReaderIssue, ReaderSession } from './reader-session';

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

  // For the closing page of a finished series: never blocks reading either.
  const mangaQuery = useQuery({ ...mangaQueryOptions(mangaId), enabled: validIds });

  // Opened from «El número de la semana»: previous and next are the issue's.
  const issueState = issueFromState(location.state);
  const weekly = useIssue({ opened: true, enabled: validIds && issueState !== undefined });

  // Progress that never reached the server, read once per chapter opened: the reader must not
  // move when it gets sent.
  const [opened, setOpened] = useState(() => ({ chapterId, pending: pendingEntry(chapterId) }));
  // Not `!==`: a wrong address gives NaN, which would be a new chapter forever.
  if (!Object.is(opened.chapterId, chapterId)) setOpened({ chapterId, pending: pendingEntry(chapterId) });

  if (!validIds) {
    return <ReaderStatus mangaId={null}>Ruta de capítulo no válida.</ReaderStatus>;
  }

  const failed = chapterQuery.error ?? pagesQuery.error;
  if (failed) {
    return (
      <ReaderStatus mangaId={mangaId}>
        <p className="text-lg font-bold text-fg">No se pudo abrir el capítulo</p>
        <p className="max-w-md">{failed.message}</p>
        <button
          type="button"
          onClick={() => {
            void chapterQuery.refetch();
            void pagesQuery.refetch();
          }}
          className={buttonClass('primary')}
        >
          Reintentar
        </button>
      </ReaderStatus>
    );
  }

  if (!chapterQuery.data || !pagesQuery.data) {
    return (
      <ReaderStatus mangaId={mangaId}>
        <LoadingText>{chapterQuery.data ? 'Obteniendo páginas…' : 'Cargando capítulo…'}</LoadingText>
      </ReaderStatus>
    );
  }

  const chapter = applyPending(chapterQuery.data, opened.pending);
  const place = issueState && weekly.issue ? placeIn(weekly.issue, chapter.id) : null;
  // Not in it, or it could not be loaded: the normal reader. Until it is known, no neighbours.
  const issue: ReaderIssue | undefined =
    issueState && (place || weekly.isPending)
      ? { state: issueState, at: place && weekly.issue ? { issue: weekly.issue, place } : null }
      : undefined;
  const adjacent = issue
    ? { previous: issue.at?.place.previous, next: issue.at?.place.next }
    : chaptersQuery.data
      ? findAdjacentChapters(chaptersQuery.data, chapter)
      : { previous: undefined, next: undefined };

  return (
    <ReaderSession
      key={chapter.id}
      mangaId={mangaId}
      mangaTitle={chapter.manga.title}
      manga={mangaQuery.data}
      chapter={chapter}
      pages={pagesQuery.data}
      adjacent={adjacent}
      chapters={chaptersQuery.data ?? NO_CHAPTERS}
      startAtEnd={isStartAtEndState(location.state)}
      visitPage={pageFromState(location.state)}
      issue={issue}
    />
  );
}

const NO_CHAPTERS: readonly ChapterListItemFragment[] = [];

function ReaderStatus({ mangaId, children }: { mangaId: number | null; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-black p-6 text-center text-sm text-muted">
      {children}
      <Link to={mangaId === null ? '/' : `/manga/${mangaId}`} className={buttonClass('ghost')}>
        Volver
      </Link>
    </div>
  );
}

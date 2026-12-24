import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { EmptyState, LoadingText } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { buttonClass } from '../../components/styles';
import { usePageScroll } from '../../lib/use-page-scroll';
import { chapterPagesQueryOptions } from '../reader/reader-queries';
import { IssueCover } from './issue-cover';
import { IssueEdge } from './issue-edge';
import { count, numberRange, pagesOf } from './issue-format';
import { useEscape } from './issue-nav';
import { type LibraryIssue, keepGathering, patchIssueChapter, useIssue, useOpenIssue } from './issue-queries';
import { seriesLeft } from './weekly-issue';

/** The front page and the contents: `/numero`. */
export function IssuePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { status, issue, isPending, isError, settled, refetch } = useIssue();
  const open = useOpenIssue();
  const queryClient = useQueryClient();
  usePageScroll();

  const shown = status !== null;
  useEffect(() => {
    if (shown) keepGathering(queryClient);
  }, [shown, queryClient]);

  const written = useRef(false);
  useEffect(() => {
    // Not from a cache that is being renewed: what is written stays for the week.
    if (status !== 'new' || !issue || !settled || written.current) return;
    written.current = true;
    void open(issue);
  }, [status, issue, settled, open]);

  // Back to where one came from, which is Home.
  const leave = () => void (location.key === 'default' ? navigate('/', { replace: true }) : navigate(-1));
  useEscape(leave);

  if (issue) return <Contents issue={issue} onLeave={leave} />;
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center">
      {isPending ? (
        <LoadingText>Cargando…</LoadingText>
      ) : (
        <div className="mx-auto w-full max-w-2xl px-(--gutter)">
          <EmptyState
            title={isError ? 'No se pudo cargar el número' : 'Todavía no hay número'}
            detail={
              isError
                ? undefined
                : 'Sale los domingos, cuando al menos dos de las series que llevas al día tienen capítulo nuevo.'
            }
          >
            {isError && (
              <button type="button" onClick={refetch} className={buttonClass('primary')}>
                Reintentar
              </button>
            )}
            <Link to="/" className={buttonClass(isError ? 'secondary' : 'primary')}>
              Volver al inicio
            </Link>
          </EmptyState>
        </div>
      )}
    </main>
  );
}

/** Asks for the page lists that are unknown, one at a time: it says how long they are and warms up the source. */
function usePageLists(issue: LibraryIssue) {
  const queryClient = useQueryClient();
  const chapters = issue.series.flatMap((series) => series.chapters);
  const missing = useRef<number[]>([]);
  useEffect(() => {
    missing.current = chapters.filter((chapter) => chapter.pageCount <= 0).map((chapter) => chapter.id);
  });
  const all = chapters.map((chapter) => chapter.id).join();

  useEffect(() => {
    let alive = true;
    void (async () => {
      for (const id of missing.current) {
        if (!alive) return;
        try {
          const pages = await queryClient.fetchQuery(chapterPagesQueryOptions(id));
          patchIssueChapter(queryClient, id, { pageCount: pages.length });
        } catch {
          // It will be asked for again when it is read.
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [all, queryClient]);
}

const OVER = { issue: true, over: true } as const;

function Contents({ issue, onLeave }: { issue: LibraryIssue; onLeave: () => void }) {
  usePageLists(issue);
  const left = seriesLeft(issue);
  const started = issue.series.some((series) => series.chapters.some((chapter) => chapter.isRead));
  const first = left[0] ?? issue.series[0]!;

  return (
    <main className="md:grid md:h-dvh md:grid-cols-[auto_minmax(0,1fr)]">
      <IssueCover
        issue={issue}
        as="h1"
        className="h-dvh w-full md:w-[min(calc(100dvh*3/4.05),55vw)]"
        corner={
          <button
            type="button"
            aria-label="Volver"
            onClick={onLeave}
            className="flex size-12 items-center justify-center bg-ground text-fg hover:text-obi"
          >
            <Icon name="back" />
          </button>
        }
      />
      <section
        aria-labelledby="contents-title"
        className="flex min-h-dvh flex-col justify-between gap-8 px-(--gutter) pt-10 pb-14 md:min-h-0 md:overflow-y-auto"
      >
        <h2 id="contents-title" className="title text-[21vw] md:text-[clamp(3.5rem,7.4vw,8rem)]">
          En este <br />
          número
        </h2>
        <ol className="border-b-2 border-line">
          {issue.series.map(({ manga, chapters }) => {
            const read = chapters.every((chapter) => chapter.isRead);
            const pages = pagesOf(chapters);
            return (
              <li key={manga.id} className="border-t-2 border-line">
                <Link
                  to={`/numero/${manga.id}`}
                  state={OVER}
                  className={`grid grid-cols-[minmax(5rem,auto)_minmax(0,1fr)] items-center gap-x-4 py-2.5 hover:bg-fg hover:text-ground md:grid-cols-[minmax(7rem,auto)_minmax(0,1fr)_auto] ${read ? 'opacity-45' : ''}`}
                >
                  <span className="title text-[3.75rem] max-md:row-span-2 md:text-[clamp(3rem,5.4vw,5.5rem)]">
                    {numberRange(chapters)}
                  </span>
                  <span className="line-clamp-2 text-lg leading-tight font-bold">{manga.title}</span>
                  <span className="text-sm font-semibold opacity-65">
                    {read ? 'Leído' : pages !== null && count(pages, 'página', 'páginas')}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
        <div>
          <Link to={`/numero/${first.manga.id}`} state={OVER} className={buttonClass('primary', 'lg')}>
            {left.length === 0 ? 'Leer otra vez' : started ? 'Seguir' : 'Empezar'}
          </Link>
        </div>
      </section>
      <div className="fixed inset-x-0 bottom-0 z-10">
        <IssueEdge issue={issue} state={OVER} />
      </div>
    </main>
  );
}

import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { LoadingText } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { InkTitle } from '../../components/ink-title';
import { isLight, useCoverTone } from '../../lib/cover-tone';
import { coverOf } from '../../lib/own-cover';
import { useSharpestCover } from '../../lib/sharpest-cover';
import { type IssueLocationState, issueFromState } from '../reader/reader-location';
import { chapterPagesQueryOptions } from '../reader/reader-queries';
import { IssueEdge } from './issue-edge';
import { count, numberOf, pagesOf } from './issue-format';
import { useBackToIssue, useEscape } from './issue-nav';
import { type LibraryIssue, type LibraryIssueSeries, useIssue } from './issue-queries';
import { entryOf } from './weekly-issue';

/** Pages of the chapter decoded in advance, so that it opens at once. */
const WARM_PAGES = 2;
const KEYS = new Set([' ', 'Enter', 'ArrowLeft', 'ArrowRight', 'a', 'A', 'd', 'D', 'PageDown']);

/** What opens each series of the issue: `/numero/:mangaId`. */
export function TitlePage() {
  const mangaId = Number(useParams().mangaId);
  const { issue, isPending } = useIssue({ opened: true });
  const series = issue?.series.find((item) => item.manga.id === mangaId);

  if (issue && series) return <Title key={mangaId} issue={issue} series={series} />;
  if (isPending) {
    return (
      <main className="flex min-h-dvh items-center justify-center">
        <LoadingText>Cargando…</LoadingText>
      </main>
    );
  }
  return <Navigate to="/numero" replace />;
}

function Title({ issue, series }: { issue: LibraryIssue; series: LibraryIssueSeries }) {
  const navigate = useNavigate();
  const over = issueFromState(useLocation().state)?.over === true;
  const state: IssueLocationState = { issue: true, ...(over ? { over } : {}) };
  const back = useBackToIssue(over);
  useEscape(back);

  const { manga, chapters } = series;
  const entry = entryOf(series);
  const tone = useCoverTone(coverOf(manga));
  const art = useSharpestCover(manga, undefined);
  const pages = pagesOf(chapters);
  const detail = [
    chapters.length > 1 && count(chapters.length, 'capítulo', 'capítulos'),
    pages !== null && count(pages, 'página', 'páginas'),
  ]
    .filter(Boolean)
    .join(' · ');

  const list = useQuery(chapterPagesQueryOptions(entry.id));
  const from = entry.isRead ? 0 : entry.lastPageRead;
  useEffect(() => {
    for (const url of list.data?.slice(from, from + WARM_PAGES) ?? []) {
      const image = new Image();
      image.src = url;
      void image.decode().catch(() => undefined);
    }
  }, [list.data, from]);

  const read = useCallback(() => {
    const target = `/manga/${manga.id}/chapter/${entry.id}`;
    void navigate(target, { replace: true, state: { issue: true, ...(over ? { over } : {}) } });
  }, [navigate, manga.id, entry.id, over]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || !KEYS.has(event.key)) return;
      // A focused link or button takes its own press.
      const pressing = event.key === ' ' || event.key === 'Enter';
      if (pressing && event.target instanceof HTMLElement && event.target.closest('a, button')) return;
      event.preventDefault();
      read();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [read]);

  return (
    <main
      className={`relative flex h-dvh flex-col overflow-hidden ps-(--edge-start) md:block ${tone && isLight(tone) ? 'text-ground' : 'text-fg'}`}
      style={{ backgroundColor: tone ?? undefined }}
    >
      <p className="title pt-6 text-[min(52vw,28dvh)] leading-[0.76] md:text-[min(25vw,45dvh)]">{numberOf(entry)}</p>
      {detail && <p className="mt-3 font-semibold md:absolute md:bottom-[7dvh] md:left-(--edge-start)">{detail}</p>}
      <InkTitle className="relative z-[1] mt-4 w-[92%] text-fg [--title-h:22dvh] [--title-max:6.5rem] md:absolute md:bottom-[17dvh] md:left-(--edge-start) md:w-[74vw] md:[--title-h:34dvh] md:[--title-max:14vw]">
        {manga.title}
      </InkTitle>
      <div className="-ms-(--edge-start) -mt-8 min-h-0 flex-1 md:absolute md:inset-y-0 md:right-0 md:m-0 md:w-[44%]">
        {art.src && (
          <img src={art.src} onError={art.onError} alt="" className="size-full object-cover object-[50%_15%]" />
        )}
      </div>
      <button type="button" aria-label={`Leer ${manga.title}`} onClick={read} className="absolute inset-0 z-10" />
      <button
        type="button"
        aria-label="Volver al número"
        onClick={back}
        className="absolute top-0 right-0 z-20 flex size-14 items-center justify-center bg-ground text-fg hover:text-obi"
      >
        <Icon name="close" />
      </button>
      <div className="absolute inset-x-0 bottom-0 z-20">
        <IssueEdge issue={issue} state={state} replace />
      </div>
    </main>
  );
}

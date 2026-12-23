import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { LoadingText } from '../../components/feedback';
import { TEXT_LINK, buttonClass } from '../../components/styles';
import { coverOf } from '../../lib/own-cover';
import { usePageScroll } from '../../lib/use-page-scroll';
import { issueFromState } from '../reader/reader-location';
import { IssueEdge } from './issue-edge';
import { count, pagesOf } from './issue-format';
import { useBackToIssue, useEscape } from './issue-nav';
import { type LibraryIssue, useIssue } from './issue-queries';
import { lastSunday, seriesLeft } from './weekly-issue';

/** The last page of the issue: `/numero/fin`. */
export function ClosingPage() {
  const { issue, isPending } = useIssue({ opened: true });
  usePageScroll();

  if (issue) return <Closing issue={issue} />;
  if (isPending) {
    return (
      <main className="flex min-h-dvh items-center justify-center">
        <LoadingText>Cargando…</LoadingText>
      </main>
    );
  }
  return <Navigate to="/numero" replace />;
}

/** The first Sunday after `now`. */
function nextSunday(now: Date): Date {
  const date = lastSunday(now);
  date.setDate(date.getDate() + 7);
  return date;
}

function Closing({ issue }: { issue: LibraryIssue }) {
  const over = issueFromState(useLocation().state)?.over === true;
  const back = useBackToIssue(over);
  useEscape(back);
  const [now] = useState(() => new Date());

  const chapters = issue.series.flatMap((series) => series.chapters);
  const pages = pagesOf(chapters);
  const left = seriesLeft(issue).length;
  const next = nextSunday(now).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });

  return (
    <main className="relative flex min-h-dvh flex-col">
      <div
        className={`grid min-h-[38dvh] flex-1 auto-rows-fr gap-0.5 md:flex ${issue.series.length > 6 ? 'grid-cols-3' : 'grid-cols-2'}`}
      >
        {issue.series.map(({ manga }) => (
          <div key={manga.id} className="relative flex-1 bg-raised max-md:nth-[2n+1]:nth-last-1:col-span-full">
            <img
              src={coverOf(manga) ?? undefined}
              alt=""
              className="absolute inset-0 size-full object-cover object-[50%_20%]"
            />
          </div>
        ))}
      </div>
      <div className="bg-ground px-(--gutter) pt-8 pb-14 md:absolute md:bottom-0 md:left-0 md:max-w-[78%]">
        <h1 className="title text-[19vw] md:text-[clamp(4rem,10vw,11rem)]">
          Hasta la semana <br />
          que viene
        </h1>
        <p className="mt-5 mb-6 max-w-xl text-soft">
          {count(chapters.length, 'capítulo', 'capítulos')}
          {pages !== null && ` y ${count(pages, 'página', 'páginas')}`}. El próximo número sale el domingo {next}.
        </p>
        <div className="flex flex-wrap items-center gap-x-7 gap-y-4">
          <Link to="/" replace className={buttonClass('primary', 'lg')}>
            Cerrar la revista
          </Link>
          {left > 0 && (
            <Link
              to="/numero"
              replace
              onClick={(event) => {
                if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                back();
              }}
              className={`text-sm ${TEXT_LINK}`}
            >
              {left === 1 ? 'Te falta 1 serie' : `Te faltan ${left} series`}
            </Link>
          )}
        </div>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-10">
        <IssueEdge issue={issue} state={{ issue: true, ...(over ? { over } : {}) }} replace />
      </div>
    </main>
  );
}

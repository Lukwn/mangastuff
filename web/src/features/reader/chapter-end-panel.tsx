import { type MouseEvent, useState } from 'react';
import { Link } from 'react-router';
import { buttonClass } from '../../components/styles';
import type { ChapterListItemFragment } from '../../graphql/generated/graphql';
import { unreadLeft } from '../manga/chapter-copies';
import { chapterNumber, chapterTitle } from '../manga/chapter-label';
import { entryOf } from '../issue/weekly-issue';
import type { EndingLocationState } from './reader-location';
import type { ReaderIssue } from './reader-session';
import { finishDate } from './reading-pace';

interface ChapterEndPanelProps {
  mangaId: number;
  chapter: ChapterListItemFragment;
  next: ChapterListItemFragment | undefined;
  chapters: readonly ChapterListItemFragment[];
  /** Right-to-left paged reading: what comes next is on the left. */
  rtl: boolean;
  /** It takes the place of a page: it arrives turning like one. */
  paged: boolean;
  /** Set when this was the end of the series: the way to its closing page. */
  ending?: { mangaTitle: string; open: () => void } | undefined;
  /** Read inside the issue: what follows a series is the next one, or the end of the magazine. */
  issue?: (ReaderIssue & { onwards: string | undefined; goOn: () => void; back: () => void }) | undefined;
}

/** Leaves modified clicks to the browser. */
const instead = (action: () => void) => (event: MouseEvent) => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  action();
};

const FOLLOWING =
  'group flex flex-col justify-between gap-10 bg-obi p-5 text-ground focus-visible:outline-ground max-sm:min-h-[52dvh] sm:aspect-[2/3] sm:p-[8%]';
const FOLLOW_BUTTON = buttonClass('primary', 'lg', 'bg-ground! text-fg! group-hover:bg-fg! group-hover:text-ground!');

/**
 * Last spread of a chapter: the one just read and the one that follows. In cascade it is
 * tall on purpose, so that the last page can reach the "current page" line.
 */
export function ChapterEndPanel({ mangaId, chapter, next, chapters, rtl, paged, ending, issue }: ChapterEndPanelProps) {
  const [now] = useState(() => new Date());
  // This one may not be saved as read yet.
  const left = unreadLeft(chapters, chapter.id);
  const finish = finishDate(chapters, now, left);

  return (
    <section data-reader-end="" aria-label="Fin del capítulo" className={paged ? '' : 'py-[14dvh]'}>
      <div className="mx-auto grid w-full max-w-[calc((100dvh-9rem)*4/3)] perspective-[120rem] sm:grid-cols-2">
        <div
          className={`flex flex-col justify-between gap-6 bg-fg p-5 text-ground sm:aspect-[2/3] sm:p-[8%] ${rtl ? 'sm:order-2' : ''} ${
            paged ? `transition-transform duration-600 ease-out ${rtl ? 'sm:origin-left sm:starting:-rotate-y-110' : 'sm:origin-right sm:starting:rotate-y-110'}` : ''
          }`}
        >
          <ChapterMark chapter={chapter} className="max-sm:text-[5rem]" />
          <p className="flex items-center justify-between gap-4 font-bold">
            Leído.
            <Link
              to={issue ? '/numero' : `/manga/${mangaId}`}
              onClick={issue && instead(issue.back)}
              className="underline decoration-2 underline-offset-4 focus-visible:outline-ground"
            >
              {issue ? 'Volver al número' : 'Volver a la ficha'}
            </Link>
          </p>
        </div>

        {next ? (
          <Link
            to={`/manga/${mangaId}/chapter/${next.id}`}
            replace
            state={issue?.at ? issue.state : undefined}
            aria-label={`Siguiente: ${next.name}`}
            className="group flex flex-col justify-between gap-10 bg-obi p-5 text-ground focus-visible:outline-ground max-sm:min-h-[52dvh] sm:aspect-[2/3] sm:p-[8%]"
          >
            <ChapterMark chapter={next} className="max-sm:text-[13rem]" />
            <span className="space-y-5">
              {left > 1 && (
                <span className="block max-w-72 font-bold">
                  Te quedan {left}.{finish && ` A este ritmo llegas al último ${finish}.`}
                </span>
              )}
              <span className={buttonClass('primary', 'lg', 'bg-ground! text-fg! group-hover:bg-fg! group-hover:text-ground!')}>
                Seguir
              </span>
            </span>
          </Link>
        ) : issue ? (
          <IssueEnd issue={issue} />
        ) : ending ? (
          <Link
            to={`/manga/${mangaId}/fin`}
            state={{ justRead: chapter.id } satisfies EndingLocationState}
            onClick={instead(ending.open)}
            className={FOLLOWING}
          >
            <span className="title text-[13rem] leading-[0.78] sm:text-[min(16rem,32dvh)]">Fin</span>
            <span className="space-y-5">
              <span className="block max-w-72 font-bold">Has terminado {ending.mangaTitle}.</span>
              <span className={FOLLOW_BUTTON}>Ver el final</span>
            </span>
          </Link>
        ) : (
          <div className="flex flex-col justify-between gap-10 bg-obi p-5 text-ground sm:aspect-[2/3] sm:p-[8%]">
            <p className="title text-[5.5rem] sm:text-[min(8rem,11dvh)]">No hay más</p>
            <p className="max-w-72 font-bold">Es el último capítulo que ha salido.</p>
          </div>
        )}
      </div>
    </section>
  );
}

function IssueEnd({ issue }: { issue: NonNullable<ChapterEndPanelProps['issue']> }) {
  const { at, onwards, state, goOn } = issue;
  // While the issue loads there is no telling what follows.
  if (!at || !onwards) return <div aria-busy="true" className="bg-obi max-sm:min-h-[52dvh] sm:aspect-[2/3]" />;
  const series = at.place.nextSeries;
  return (
    <Link
      to={onwards}
      state={state}
      replace
      onClick={instead(goOn)}
      aria-label={series ? `Siguiente serie: ${series.manga.title}` : 'Cerrar la revista'}
      className={FOLLOWING}
    >
      {series ? (
        <ChapterMark chapter={entryOf(series)} className="max-sm:text-[13rem]" />
      ) : (
        <span className="title text-[13rem] leading-[0.78] sm:text-[min(16rem,32dvh)]">Fin</span>
      )}
      <span className="space-y-5">
        <span className="title line-clamp-3 block text-5xl">
          {series ? series.manga.title : `Esta era la última serie del número ${at.issue.number}.`}
        </span>
        <span className={FOLLOW_BUTTON}>{series ? 'Seguir' : 'Cerrar la revista'}</span>
      </span>
    </Link>
  );
}

/** The number as large as the page allows, or the name when it has none. */
function ChapterMark({ chapter, className }: { chapter: ChapterListItemFragment; className: string }) {
  const number = chapterNumber(chapter);
  const title = chapterTitle(chapter);
  if (number === null) {
    return (
      <span className="title line-clamp-5 pb-[0.15em] text-6xl text-balance wrap-anywhere sm:text-7xl">{chapter.name}</span>
    );
  }
  const size = `min(46dvh, 88cqw / ${Math.max(number.length * 0.45, 0.9).toFixed(2)})`;
  return (
    <span className="@container block">
      <span className={`title block leading-[0.78] ${className}`} style={{ '--mark': size } as React.CSSProperties}>
        <span className="sm:text-(length:--mark)">{number}</span>
      </span>
      {title && <span className="mt-4 line-clamp-3 block text-lg leading-snug font-bold sm:text-xl">{title}</span>}
    </span>
  );
}

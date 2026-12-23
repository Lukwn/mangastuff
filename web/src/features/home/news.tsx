import { useState } from 'react';
import { Link } from 'react-router';
import { buttonClass } from '../../components/styles';
import { coverOf } from '../../lib/own-cover';
import { relativeDay } from '../../lib/relative-day';
import type { LibraryManga } from '../library/library-utils';
import { isGathered } from '../manga/chapter-batch';
import { chapterNumber } from '../manga/chapter-label';
import { IssueCover } from '../issue/issue-cover';
import type { LibraryIssue } from '../issue/issue-queries';
import { seriesLeft } from '../issue/weekly-issue';

const WEEK_MS = 7 * 86_400_000;

/** The contents page: the chapters that have just come out, by number. */
export function News({
  mangas,
  issue,
}: {
  mangas: readonly LibraryManga[];
  /** The issue of the week, while there is something of it to read. */
  issue?: { status: 'new' | 'reading'; issue: LibraryIssue } | undefined;
}) {
  const [now] = useState(() => Date.now());
  const [pointed, setPointed] = useState<LibraryManga | null>(null);
  if (mangas.length === 0) return null;

  const featured = mangas.find((manga) => manga.id === pointed?.id) ?? mangas[0];
  const cover = featured && coverOf(featured);
  const thisWeek = mangas.filter((manga) => now - Number(manga.latestUploadedChapter?.uploadDate) < WEEK_MS).length;
  const upToDate = mangas.filter((manga) => manga.unreadCount === 1).length;

  return (
    <section
      aria-labelledby="news-title"
      className="-ms-(--edge-start) -me-(--edge-end) grid gap-x-16 gap-y-7 bg-obi ps-(--edge-start) pe-(--edge-end) py-12 text-ground md:grid-cols-[minmax(13rem,25rem)_1fr] md:py-20"
    >
      <div>
        <h2 id="news-title" className="title text-[5.75rem] md:text-[clamp(6rem,10.4vw,10rem)]">
          Nuevo
        </h2>
        <p className="mt-4 max-w-72 font-semibold md:mt-6">
          {issue ? (
            issueSentence(issue)
          ) : (
            <>
              {thisWeek === 0
                ? 'Esta semana no ha salido nada. Esto es lo último.'
                : thisWeek === 1
                  ? 'Un capítulo esta semana.'
                  : `${thisWeek} mangas con capítulo esta semana.`}
              {upToDate > 0 && ` ${upToDate === 1 ? 'Uno te pone' : `${upToDate} te ponen`} al día.`}
            </>
          )}
        </p>
        {issue ? (
          <div className="mt-7 w-[54%] md:mt-9 md:w-full">
            <Link
              to="/numero"
              aria-label={`Abrir el número ${issue.issue.number}`}
              className="block outline-3 outline-ground transition-[translate] duration-200 hover:-translate-y-1.5"
            >
              <IssueCover issue={issue.issue} className="aspect-[3/4.05] w-full" />
            </Link>
            <Link
              to="/numero"
              className={buttonClass('primary', 'lg', 'mt-5 bg-ground! text-fg! hover:bg-fg! hover:text-ground!')}
            >
              {issue.status === 'new' ? 'Leer el número' : 'Seguir con el número'}
            </Link>
          </div>
        ) : (
          cover && <img src={cover} alt="" className="mt-9 aspect-[2/3] w-56 object-cover max-md:hidden" />
        )}
      </div>
      <ul className="border-b-2 border-ground">
        {mangas.map((manga) => (
          <li key={manga.id} className="border-t-2 border-ground">
            <Link
              to={`/manga/${manga.id}`}
              onPointerEnter={() => setPointed(manga)}
              onFocus={() => setPointed(manga)}
              className="grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-x-4 py-3 outline-offset-0 transition-[padding,background-color,color] duration-200 focus-visible:outline-ground pointer-fine:hover:bg-ground pointer-fine:hover:px-4.5 pointer-fine:hover:text-obi md:grid-cols-[9rem_minmax(0,1fr)_auto] md:gap-x-6 md:pt-4 md:pb-3.5"
            >
              <NewsNumber>{chapterNumber({ chapterNumber: manga.latestUploadedChapter?.chapterNumber ?? -1 }) ?? '—'}</NewsNumber>
              <span className="min-w-0">
                <span className="line-clamp-2 text-lg leading-tight font-bold md:text-2xl">{manga.title}</span>
                <span className="mt-0.5 block text-sm font-semibold md:hidden">{whenOf(manga)}</span>
              </span>
              <time className="font-semibold max-md:hidden">{whenOf(manga)}</time>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function issueSentence({ status, issue }: { status: 'new' | 'reading'; issue: LibraryIssue }): string {
  if (status === 'new') {
    return `Ha salido el número ${issue.number}: ${issue.series.length} series para leer de una sentada.`;
  }
  const left = seriesLeft(issue).length;
  return `Vas por el número ${issue.number}. ${left === 1 ? 'Te queda una serie.' : `Te quedan ${left} series.`}`;
}

function NewsNumber({ children }: { children: string }) {
  return (
    <span className={`title ${children.length > 4 ? 'text-[2.75rem] md:text-[3.75rem]' : 'text-[3.75rem] md:text-[5.5rem]'}`}>
      {children}
    </span>
  );
}

function whenOf(manga: LibraryManga): string {
  if (isGathered(manga)) return `${manga.unreadCount} capítulos listos`;
  return relativeDay(Number(manga.latestUploadedChapter?.uploadDate));
}

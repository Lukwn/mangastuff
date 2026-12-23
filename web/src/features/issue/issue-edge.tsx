import { Link } from 'react-router';
import { useCoverTone } from '../../lib/cover-tone';
import { coverOf } from '../../lib/own-cover';
import type { IssueLocationState } from '../reader/reader-location';
import { pagesOf } from './issue-format';
import type { LibraryIssue, LibraryIssueSeries } from './issue-queries';

/** Where the reader is: it counts what has been seen of it. */
export interface EdgePosition {
  chapterId: number;
  page: number;
  pageCount: number;
}

/** The edge of the magazine: a segment per series, filled up to what is read. */
export function IssueEdge({
  issue,
  current,
  state,
  replace = false,
}: {
  issue: LibraryIssue;
  current?: EdgePosition;
  state: IssueLocationState;
  replace?: boolean;
}) {
  const known = issue.series.every((series) => pagesOf(series.chapters) !== null);
  return (
    <nav aria-label="Series del número" className="flex h-[max(8px,0.9vw)] gap-0.5 bg-ground">
      {issue.series.map((series) => (
        <Segment
          key={series.manga.id}
          series={series}
          weight={known ? pagesOf(series.chapters)! : 1}
          current={current}
          state={state}
          replace={replace}
        />
      ))}
    </nav>
  );
}

function Segment({
  series,
  weight,
  current,
  state,
  replace,
}: {
  series: LibraryIssueSeries;
  weight: number;
  current: EdgePosition | undefined;
  state: IssueLocationState;
  replace: boolean;
}) {
  const tone = useCoverTone(coverOf(series.manga));
  const byPages = pagesOf(series.chapters) !== null;
  let read = 0;
  let total = 0;
  for (const chapter of series.chapters) {
    const size = byPages ? chapter.pageCount : 1;
    total += size;
    if (chapter.id === current?.chapterId) {
      read += current.pageCount > 0 ? (size * (current.page + 1)) / current.pageCount : 0;
    } else if (chapter.isRead) read += size;
  }

  return (
    <Link
      to={`/numero/${series.manga.id}`}
      state={state}
      replace={replace}
      title={series.manga.title}
      aria-label={series.manga.title}
      className="relative h-full basis-0 bg-hover after:absolute after:inset-x-0 after:-top-3 after:bottom-0"
      style={{ flexGrow: weight }}
    >
      <span
        className="absolute inset-y-0 left-0 bg-fg"
        style={{ width: `${Math.min(read / total, 1) * 100}%`, backgroundColor: tone ?? undefined }}
      />
    </Link>
  );
}

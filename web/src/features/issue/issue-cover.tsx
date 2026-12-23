import type { ReactNode } from 'react';
import { InkTitle } from '../../components/ink-title';
import { useSharpestCover } from '../../lib/sharpest-cover';
import { numberOf } from './issue-format';
import type { LibraryIssue } from './issue-queries';

/** The front page of an issue. Everything scales with its width, which `className` decides. */
export function IssueCover({
  issue,
  as = 'h3',
  className,
  corner,
}: {
  issue: LibraryIssue;
  as?: 'h1' | 'h3';
  className: string;
  /** Something of the page, over the top left corner of the art. */
  corner?: ReactNode;
}) {
  const [lead, ...rest] = issue.series;
  const art = useSharpestCover(lead!.manga, undefined);
  const date = issue.date.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });

  return (
    <div className={`@container relative overflow-hidden bg-solid text-ground ${className}`}>
      <div className="absolute inset-x-0 top-0 h-[25cqw] overflow-hidden bg-obi">
        <span className="title absolute top-[1.4cqw] left-[2.6cqw] text-[25.6cqw] leading-[0.8] whitespace-nowrap">
          Mangastuff
        </span>
      </div>
      {art.src && (
        <img
          src={art.src}
          onError={art.onError}
          alt=""
          className="absolute top-[25cqw] left-0 h-[calc(100%-25cqw)] w-full object-cover object-[50%_12%]"
        />
      )}
      <span className="absolute top-[25cqw] right-0 bg-ground px-[2.4cqw] py-[1.3cqw] text-[3.1cqw] font-semibold text-fg">
        N.º {issue.number} · {date}
      </span>
      {corner && <div className="absolute top-[25cqw] left-0">{corner}</div>}
      <InkTitle
        as={as}
        start="4cqw"
        maxLines={3}
        className="absolute bottom-[11cqw] left-[4cqw] w-[96cqw] text-fg [--title-h:30cqw] [--title-max:11.4cqw]"
      >
        {lead!.manga.title}
      </InkTitle>
      <div className="absolute inset-x-0 bottom-0 h-[11cqw] bg-ground px-[4cqw] pb-[1cqw] text-[5.9cqw] text-fg">
        {/* One line high: what does not fit whole wraps out of sight. */}
        <p className="title flex h-full flex-wrap content-start gap-x-[4cqw] overflow-hidden">
          <span aria-hidden="true" className="-mr-[4cqw] h-full w-0" />
          {rest.map(({ manga, chapters }) => (
            <span key={manga.id} className="flex h-full items-center gap-[1.4cqw] whitespace-nowrap">
              {manga.title} <span className="text-obi">{numberOf(chapters[0]!)}</span>
            </span>
          ))}
        </p>
      </div>
    </div>
  );
}

import type { CSSProperties } from 'react';
import { titleSize } from '../lib/title-size';

/**
 * Headline that cuts into the illustration behind it: as large as its box lets it be, on a
 * block of page that starts at the edge of the screen. `className` gives the box its limits
 * (`--title-max`, `--title-h`) and its width.
 */
export function InkTitle({
  as: Heading = 'h1',
  id,
  children,
  className,
  start = 'var(--edge-start)',
  maxLines,
}: {
  as?: 'h1' | 'h2' | 'h3';
  id?: string;
  children: string;
  className: string;
  /** Distance from the left edge of the block to the text. */
  start?: string;
  maxLines?: number;
}) {
  const line: CSSProperties = { paddingInlineStart: start };
  return (
    <div className={`@container ${className}`} style={{ marginInlineStart: `calc(${start} * -1)` }}>
      <Heading
        id={id}
        className="title grid py-[0.16em] text-balance wrap-anywhere"
        style={{ '--title-w': `(100cqw - ${start})`, fontSize: titleSize(children, maxLines) } as CSSProperties}
      >
        {/* The padding above is what the blocks stick out of their lines.
            All the blocks first: otherwise each line would cover the tails of the one above. */}
        <span aria-hidden="true" className="[grid-area:1/1]">
          <span className="ink-lines bg-ground text-transparent select-none" style={line}>
            {children}
          </span>
        </span>
        <span className="relative [grid-area:1/1]">
          <span className="ink-lines" style={line}>
            {children}
          </span>
        </span>
      </Heading>
    </div>
  );
}

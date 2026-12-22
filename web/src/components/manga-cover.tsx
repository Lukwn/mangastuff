import { type ReactNode, useState } from 'react';

interface MangaCoverProps {
  title: string;
  thumbnailUrl: string | null | undefined;
  /** Text for the image when nothing next to it says which manga it is. */
  alt?: string;
  /** Above the fold: loaded at once. */
  eager?: boolean;
  className?: string;
  /** Overlays (badges) drawn on top of the cover. */
  children?: ReactNode;
}

/**
 * 2:3 cover drawn as a printed volume: lazy image (grids can be long), or the title when
 * the cover is missing or fails to load.
 */
export function MangaCover({ title, thumbnailUrl, alt = '', eager = false, className = '', children }: MangaCoverProps) {
  const [failed, setFailed] = useState(false);
  return (
    <div
      data-cover=""
      className={`spine relative aspect-[2/3] overflow-hidden rounded-cover bg-raised shadow-cover ${className}`}
    >
      {thumbnailUrl && !failed ? (
        <img
          src={thumbnailUrl}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-[scale] duration-500 ease-out group-hover:scale-[1.035]"
        />
      ) : (
        <div className="flex h-full items-end bg-linear-to-br from-hover to-surface p-[10%]">
          <span className="line-clamp-4 text-[0.8125rem] leading-tight font-bold break-words text-muted">{title}</span>
        </div>
      )}
      {children}
    </div>
  );
}

/** Marker hanging from the top edge of a cover, like the paper band of a volume. */
export function CoverTab({
  tone = 'ink',
  side = 'left',
  title,
  children,
}: {
  tone?: 'obi' | 'ink';
  side?: 'left' | 'right';
  title?: string;
  children: ReactNode;
}) {
  return (
    <span
      title={title}
      className={`absolute top-0 z-1 flex h-6 min-w-6 items-center justify-center gap-0.5 rounded-b-[0.3125rem] px-1.5 text-xs font-bold tabular-nums ${
        side === 'left' ? 'left-2' : 'right-2'
      } ${tone === 'obi' ? 'bg-obi text-ground' : 'bg-ground/85 text-fg'}`}
    >
      {children}
    </span>
  );
}

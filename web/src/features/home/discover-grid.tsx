import { memo } from 'react';
import type { DiscoverMedia } from './anilist-client';
import { preferredTitle } from './home-utils';

/** Covers of «Descubrir», with nothing on top of them. `className` sets the columns. */
export function DiscoverGrid({
  items,
  noteOf,
  className = 'grid-cols-3 md:grid-cols-6',
  onSelect,
}: {
  items: readonly DiscoverMedia[];
  /** Line under the title. */
  noteOf: (media: DiscoverMedia) => string | null;
  className?: string;
  onSelect: (media: DiscoverMedia) => void;
}) {
  return (
    <ul className={`grid gap-x-3 gap-y-5 md:gap-x-5 md:gap-y-6 ${className}`}>
      {items.map((media) => (
        <li key={media.id} className="min-w-0">
          <DiscoverTile media={media} note={noteOf(media)} onSelect={onSelect} />
        </li>
      ))}
    </ul>
  );
}

const DiscoverTile = memo(function DiscoverTile({
  media,
  note,
  onSelect,
}: {
  media: DiscoverMedia;
  note: string | null;
  onSelect: (media: DiscoverMedia) => void;
}) {
  const { large, extraLarge } = media.coverImage;

  return (
    <button type="button" onClick={() => onSelect(media)} className="group block w-full text-left">
      <span className="block aspect-[2/3] overflow-hidden bg-raised outline-fg group-hover:outline-3">
        {large && (
          <img
            src={large}
            srcSet={extraLarge ? `${large} 230w, ${extraLarge} 460w` : undefined}
            sizes="(min-width: 48rem) 16vw, 45vw"
            alt=""
            loading="lazy"
            className="h-full w-full object-cover"
          />
        )}
      </span>
      <span className="mt-3 line-clamp-2 text-[0.9375rem] leading-tight font-bold wrap-break-word min-[106.25rem]:text-lg">
        {preferredTitle(media)}
      </span>
      {note && (
        <span className="mt-1 line-clamp-2 text-[0.8125rem] leading-snug text-muted min-[106.25rem]:text-base" title={note}>
          {note}
        </span>
      )}
    </button>
  );
});

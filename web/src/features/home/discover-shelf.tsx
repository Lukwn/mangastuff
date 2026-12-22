import { memo } from 'react';
import type { LibraryManga } from '../library/library-utils';
import type { DiscoverMedia, DiscoverOrigin } from './anilist-client';
import { findInLibrary, originLabel, preferredTitle } from './home-utils';

export function DiscoverShelf({
  title,
  subtitle,
  items,
  originFilter,
  libraryIndex,
  noteOf,
  onSeeAll,
  onSelect,
}: {
  /** Omitted when the section around it already has one. */
  title?: string;
  subtitle?: string;
  items: readonly DiscoverMedia[];
  /** The origin badge is only useful when origins are mixed. */
  originFilter: DiscoverOrigin;
  libraryIndex: ReadonlyMap<string, LibraryManga>;
  /** Line under the title of each card, e.g. why it is suggested. */
  noteOf?: (media: DiscoverMedia) => string | undefined;
  onSeeAll?: () => void;
  onSelect: (media: DiscoverMedia) => void;
}) {
  if (items.length === 0) return null;

  return (
    <section aria-label={title} className="space-y-3">
      {title && (
        <div className="flex items-end justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
            {subtitle && <p className="text-xs text-neutral-500">{subtitle}</p>}
          </div>
          {onSeeAll && (
            <button
              type="button"
              onClick={onSeeAll}
              className="shrink-0 text-sm text-neutral-400 hover:text-white"
            >
              Ver todo →
            </button>
          )}
        </div>
      )}
      <ul className="no-scrollbar -mx-4 flex snap-x snap-proximity scroll-px-4 gap-2.5 overflow-x-auto px-4 pb-2 sm:gap-3">
        {items.map((media) => (
          <li key={media.id} className="w-28 shrink-0 snap-start sm:w-36">
            <DiscoverCard
              media={media}
              showOriginBadge={originFilter === 'ALL' && (media.countryOfOrigin === 'KR' || media.countryOfOrigin === 'CN')}
              inLibrary={Boolean(findInLibrary(media, libraryIndex))}
              note={noteOf?.(media)}
              onSelect={onSelect}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

export const DiscoverCard = memo(function DiscoverCard({
  media,
  showOriginBadge,
  inLibrary,
  note,
  onSelect,
}: {
  media: DiscoverMedia;
  showOriginBadge: boolean;
  inLibrary: boolean;
  note?: string;
  onSelect: (media: DiscoverMedia) => void;
}) {
  const title = preferredTitle(media);
  const badge = showOriginBadge ? originLabel(media.countryOfOrigin) : null;

  return (
    <button
      type="button"
      onClick={() => onSelect(media)}
      className="group block w-full rounded-lg text-left focus-visible:outline-2 focus-visible:outline-neutral-200"
    >
      <div className="relative aspect-[2/3] overflow-hidden rounded-lg bg-neutral-900">
        {media.coverImage.large ? (
          <img
            src={media.coverImage.large}
            alt={`Portada de ${title}`}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-3xl font-semibold text-neutral-700">
            {title.slice(0, 1).toUpperCase()}
          </div>
        )}
        {media.averageScore !== null && (
          <span className="absolute top-1.5 left-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-xs font-medium text-neutral-100 tabular-nums backdrop-blur">
            ★ {media.averageScore}
          </span>
        )}
        {inLibrary && (
          <span
            title="En tu biblioteca"
            className="absolute top-1.5 right-1.5 rounded-md bg-emerald-950/90 px-1.5 py-0.5 text-xs font-semibold text-emerald-300 backdrop-blur"
          >
            ✓
          </span>
        )}
        {badge && (
          <span className="absolute bottom-1.5 left-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-neutral-200 uppercase backdrop-blur">
            {badge}
          </span>
        )}
      </div>
      <p className="mt-1.5 line-clamp-2 text-sm leading-snug text-neutral-200" title={title}>
        {title}
      </p>
      {note && (
        <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-neutral-500" title={note}>
          {note}
        </p>
      )}
    </button>
  );
});

import { memo } from 'react';
import { Icon } from '../../components/icon';
import { CoverTab, MangaCover } from '../../components/manga-cover';
import { SectionTitle } from '../../components/page-header';
import { Shelf } from '../../components/shelf';
import { SHELF_ITEM, buttonClass } from '../../components/styles';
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
  lead = false,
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
  /** The first one, printed larger than the rest. */
  lead?: boolean;
  onSeeAll?: () => void;
  onSelect: (media: DiscoverMedia) => void;
}) {
  if (items.length === 0) return null;

  return (
    <section aria-label={title} className="space-y-5 sm:space-y-7">
      {title && (
        <SectionTitle
          as="h3"
          subtitle={subtitle}
          action={
            onSeeAll && (
              <button type="button" onClick={onSeeAll} className={buttonClass('ghost', 'sm', '-mr-2')}>
                Ver todo
                <Icon name="right" className="size-4" />
              </button>
            )
          }
        >
          {title}
        </SectionTitle>
      )}
      <Shelf>
        {items.map((media, index) => (
          <li key={media.id} className={lead && index === 0 ? LEAD_ITEM : SHELF_ITEM}>
            <DiscoverCard
              media={media}
              showOriginBadge={originFilter === 'ALL' && (media.countryOfOrigin === 'KR' || media.countryOfOrigin === 'CN')}
              inLibrary={Boolean(findInLibrary(media, libraryIndex))}
              note={noteOf?.(media)}
              onSelect={onSelect}
            />
          </li>
        ))}
      </Shelf>
    </section>
  );
}

const LEAD_ITEM = 'w-[12.5rem] shrink-0 snap-start sm:w-60 xl:w-[17.5rem]';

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
  note?: string | undefined;
  onSelect: (media: DiscoverMedia) => void;
}) {
  const title = preferredTitle(media);
  const badge = showOriginBadge ? originLabel(media.countryOfOrigin) : null;

  return (
    <button type="button" onClick={() => onSelect(media)} className="group block w-full text-left">
      <MangaCover title={title} thumbnailUrl={media.coverImage.large}>
        {media.averageScore !== null && (
          <CoverTab title="Nota media en AniList">
            <Icon name="star" filled className="size-3 text-obi" />
            {media.averageScore}
          </CoverTab>
        )}
        {inLibrary && (
          <CoverTab side="right" title="En tu biblioteca">
            <Icon name="check" className="size-3.5 text-ok" />
          </CoverTab>
        )}
        {badge && (
          <span className="absolute bottom-2 left-2 z-1 bg-ground/85 px-1.5 py-0.5 text-[0.6875rem] font-semibold">
            {badge}
          </span>
        )}
      </MangaCover>
      <p className="mt-2.5 line-clamp-2 text-[0.8125rem] leading-snug font-semibold text-soft transition-colors group-hover:text-fg sm:text-sm">
        {title}
      </p>
      {note && (
        <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-faint" title={note}>
          {note}
        </p>
      )}
    </button>
  );
});

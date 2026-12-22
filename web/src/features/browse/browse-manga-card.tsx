import { type ReactNode, memo } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/icon';
import { CoverTab, MangaCover } from '../../components/manga-cover';
import { markCover } from '../../lib/view-transition';
import type { SourceManga } from './browse-queries';

interface BrowseMangaCardProps {
  manga: SourceManga;
  /** Instead of opening the manga. */
  onSelect?: ((manga: SourceManga) => void) | undefined;
  /** Line under the title. */
  note?: string;
  /** Loads the cover at once. */
  eager?: boolean;
}

const CARD_CLASS = 'group block w-full text-left';

/** Catalog / search result: cover, title and an "in library" marker. */
export const BrowseMangaCard = memo(function BrowseMangaCard({ manga, onSelect, note, eager }: BrowseMangaCardProps) {
  const content: ReactNode = (
    <>
      <MangaCover title={manga.title} thumbnailUrl={manga.thumbnailUrl} eager={eager}>
        {manga.inLibrary && (
          <CoverTab title="En tu biblioteca">
            <Icon name="check" className="size-3.5 text-ok" />
            <span className="max-sm:sr-only">En biblioteca</span>
          </CoverTab>
        )}
      </MangaCover>
      <h3 className="mt-2.5 line-clamp-2 text-[0.8125rem] leading-snug font-semibold text-soft transition-colors group-hover:text-fg sm:text-sm" title={manga.title}>
        {manga.title}
      </h3>
      {note && <p className="mt-0.5 truncate text-xs text-muted">{note}</p>}
    </>
  );
  return onSelect ? (
    <button type="button" data-testid="browse-card" onClick={() => onSelect(manga)} className={CARD_CLASS}>
      {content}
    </button>
  ) : (
    <Link to={`/manga/${manga.id}`} data-testid="browse-card" onClick={markCover} viewTransition className={CARD_CLASS}>
      {content}
    </Link>
  );
});

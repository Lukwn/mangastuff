import { type ReactNode, memo } from 'react';
import { Link } from 'react-router';
import { MangaCover } from '../../components/manga-cover';
import type { SourceManga } from './browse-queries';

interface BrowseMangaCardProps {
  manga: SourceManga;
  /** Instead of opening the manga. */
  onSelect?: ((manga: SourceManga) => void) | undefined;
}

const CARD_CLASS =
  'group block w-full rounded-lg text-left focus-visible:outline-2 focus-visible:outline-neutral-200';

/** Catalog / search result: cover, title and an "in library" marker. */
export const BrowseMangaCard = memo(function BrowseMangaCard({ manga, onSelect }: BrowseMangaCardProps) {
  const content: ReactNode = (
    <>
      <MangaCover title={manga.title} thumbnailUrl={manga.thumbnailUrl}>
        {manga.inLibrary && (
          <span className="absolute top-1.5 left-1.5 rounded-md bg-neutral-100 px-1.5 py-0.5 text-xs font-semibold text-black">
            En biblioteca
          </span>
        )}
      </MangaCover>
      <h3 className="mt-1.5 line-clamp-2 text-sm leading-snug text-neutral-200" title={manga.title}>
        {manga.title}
      </h3>
    </>
  );
  return onSelect ? (
    <button type="button" data-testid="browse-card" onClick={() => onSelect(manga)} className={CARD_CLASS}>
      {content}
    </button>
  ) : (
    <Link to={`/manga/${manga.id}`} data-testid="browse-card" className={CARD_CLASS}>
      {content}
    </Link>
  );
});

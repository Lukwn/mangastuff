import { memo } from 'react';
import { Link } from 'react-router';
import { MangaCover } from '../../components/manga-cover';
import type { SourceManga } from './browse-queries';

/** Catalog / search result: cover, title and an "in library" marker. */
export const BrowseMangaCard = memo(function BrowseMangaCard({ manga }: { manga: SourceManga }) {
  return (
    <Link
      to={`/manga/${manga.id}`}
      data-testid="browse-card"
      className="group block rounded-lg focus-visible:outline-2 focus-visible:outline-neutral-200"
    >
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
    </Link>
  );
});

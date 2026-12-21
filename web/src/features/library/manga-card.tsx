import { memo } from 'react';
import { Link } from 'react-router';
import { MangaCover } from '../../components/manga-cover';
import type { LibraryManga } from './library-utils';

/** Library grid cell: cover, title, unread badge and a "continue reading" shortcut. */
export const MangaCard = memo(function MangaCard({ manga }: { manga: LibraryManga }) {
  const continueChapter = manga.firstUnreadChapter;

  return (
    <article className="group relative" data-testid="manga-card">
      <Link to={`/manga/${manga.id}`} className="block rounded-lg focus-visible:outline-2 focus-visible:outline-neutral-200">
        <MangaCover title={manga.title} thumbnailUrl={manga.thumbnailUrl}>
          {manga.unreadCount > 0 && (
            <span
              className="absolute top-1.5 left-1.5 rounded-md bg-neutral-100 px-1.5 py-0.5 text-xs font-semibold text-black tabular-nums"
              title={`${manga.unreadCount} capítulos sin leer`}
            >
              {manga.unreadCount}
            </span>
          )}
          {manga.downloadCount > 0 && (
            <span
              className="absolute top-1.5 right-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-xs text-neutral-200 tabular-nums"
              title={`${manga.downloadCount} capítulos descargados`}
            >
              ↓{manga.downloadCount}
            </span>
          )}
        </MangaCover>
        <h2 className="mt-1.5 line-clamp-2 text-sm leading-snug text-neutral-200" title={manga.title}>
          {manga.title}
        </h2>
      </Link>
      {continueChapter && (
        // Overlay matching the cover box: the button sits on the cover's bottom-right
        // corner without nesting a link inside the card link.
        <div className="pointer-events-none absolute inset-x-0 top-0 aspect-[2/3]">
          <Link
            to={`/manga/${manga.id}/chapter/${continueChapter.id}`}
            aria-label={`Continuar ${manga.title}`}
            title="Continuar leyendo"
            className="pointer-events-auto absolute right-1.5 bottom-1.5 flex size-9 items-center justify-center rounded-full bg-black/75 text-neutral-100 backdrop-blur transition-opacity hover:bg-neutral-100 hover:text-black sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true" className="ml-0.5 size-3.5 fill-current">
              <path d="M3 1.5v13l11-6.5z" />
            </svg>
          </Link>
        </div>
      )}
    </article>
  );
});

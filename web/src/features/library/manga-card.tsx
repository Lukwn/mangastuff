import { memo } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/icon';
import { CoverTab, MangaCover } from '../../components/manga-cover';
import { coverOf } from '../../lib/own-cover';
import { markCover } from '../../lib/view-transition';
import { batchSize, isGathering } from '../manga/chapter-batch';
import type { LibraryManga } from './library-utils';

/** Library grid cell: cover, title, unread badge and a "continue reading" shortcut. */
export const MangaCard = memo(function MangaCard({
  manga,
  note,
}: {
  manga: LibraryManga;
  /** Line under the title. */
  note?: string | undefined;
}) {
  const continueChapter = manga.firstUnreadChapter;
  const batch = isGathering(manga) ? batchSize(manga.meta) : 0;

  return (
    <article className="group relative" data-testid="manga-card">
      <Link to={`/manga/${manga.id}`} onClick={markCover} viewTransition className="block">
        <MangaCover title={manga.title} thumbnailUrl={coverOf(manga)}>
          {manga.unreadCount > 0 && (
            <CoverTab
              tone="obi"
              title={batch ? `${manga.unreadCount} de ${batch} capítulos juntados` : `${manga.unreadCount} capítulos sin leer`}
            >
              {batch ? `${manga.unreadCount}/${batch}` : manga.unreadCount}
            </CoverTab>
          )}
          {manga.downloadCount > 0 && (
            <CoverTab side="right" title={`${manga.downloadCount} capítulos descargados`}>
              <Icon name="download" className="size-3.5" />
              {manga.downloadCount}
            </CoverTab>
          )}
        </MangaCover>
        <h3 className="mt-2.5 line-clamp-2 text-[0.8125rem] leading-snug font-semibold text-soft transition-colors group-hover:text-fg sm:text-sm">
          {manga.title}
        </h3>
        {note && <p className="mt-0.5 truncate text-xs text-faint">{note}</p>}
      </Link>
      {continueChapter && (
        // Overlay matching the cover box: the button sits on the cover's bottom-right
        // corner without nesting a link inside the card link.
        <div className="pointer-events-none absolute inset-x-0 top-0 aspect-[2/3]">
          <Link
            to={`/manga/${manga.id}/chapter/${continueChapter.id}`}
            aria-label={`Continuar ${manga.title}`}
            title="Continuar leyendo"
            className="pointer-events-auto absolute right-0 bottom-0 z-1 flex size-9 items-center justify-center bg-ground text-fg transition-[opacity,background-color,color] duration-150 hover:bg-obi hover:text-ground pointer-fine:size-11 pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:focus-visible:opacity-100"
          >
            <Icon name="play" filled className="ml-0.5 size-4" />
          </Link>
        </div>
      )}
    </article>
  );
});

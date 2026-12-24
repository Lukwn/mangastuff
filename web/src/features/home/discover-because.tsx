import { Link } from 'react-router';
import { OneInk } from '../../components/one-ink';
import { coverOf } from '../../lib/own-cover';
import { titleSize } from '../../lib/title-size';
import type { LibraryManga } from '../library/library-utils';
import type { DiscoverMedia } from './anilist-client';
import { DiscoverGrid } from './discover-grid';
import { volumesLabel } from './discover-layout';
import { storedAniListId } from './home-utils';
import { type BecauseShelf, cleanTitle } from './recommender';

/** «Si te gusta X»: the library manga in one ink and what its readers recommend. */
export function DiscoverBecause({
  shelves,
  mangas,
  className,
  onSelect,
}: {
  shelves: readonly BecauseShelf[];
  mangas: readonly LibraryManga[];
  className: string;
  onSelect: (media: DiscoverMedia) => void;
}) {
  if (shelves.length === 0) return null;
  // Alone, it takes the whole width with its covers in one row.
  const alone = shelves.length === 1;

  return (
    <div
      className={`grid grid-cols-1 gap-y-14 ${alone ? '' : 'xl:grid-cols-2 xl:gap-x-10 min-[106.25rem]:gap-x-18'} ${className}`}
    >
      {shelves.map((shelf) => {
        const title = `Si te gusta ${shelf.title}`;
        // The stored id, or else the title the seed took from it.
        const manga =
          mangas.find((item) => storedAniListId(item.meta) === shelf.mediaId) ??
          mangas.find((item) => cleanTitle(item.title) === shelf.title);

        return (
          <section
            key={shelf.mediaId}
            aria-label={title}
            className={`grid grid-cols-1 content-start gap-5 border-t-3 border-fg pt-4 md:grid-cols-[35%_minmax(0,1fr)] md:gap-x-7 md:pt-7 ${alone ? 'xl:grid-cols-[18%_minmax(0,1fr)]' : ''}`}
          >
            <div
              className={`min-w-0 md:block ${manga ? 'grid grid-cols-[44%_minmax(0,1fr)] items-end gap-4' : ''}`}
            >
              {manga && (
                <Link
                  to={`/manga/${manga.id}`}
                  aria-label={`Ficha de ${manga.title}`}
                  className="relative block aspect-[2/3] bg-raised"
                >
                  <OneInk cover={coverOf(manga)} position="50% 50%" className="absolute inset-0" />
                </Link>
              )}
              <div className="@container min-w-0 md:pt-5">
                <h3
                  className="title text-balance wrap-break-word [--title-h:10rem] [--title-max:3.5rem] [--title-w:100cqw] md:[--title-h:18rem] md:[--title-max:clamp(3rem,4.5vw,7.2rem)]"
                  style={{ fontSize: titleSize(title) }}
                >
                  {title}
                </h3>
              </div>
            </div>
            <div className="grid min-w-0 grid-cols-1">
              <DiscoverGrid
                items={shelf.items}
                noteOf={volumesLabel}
                className={`content-between grid-cols-3 ${alone ? 'xl:grid-cols-6' : ''}`}
                onSelect={onSelect}
              />
            </div>
          </section>
        );
      })}
    </div>
  );
}

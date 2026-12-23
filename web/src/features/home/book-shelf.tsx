import { type CSSProperties, type MouseEvent, memo, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { FilterChip } from '../../components/controls';
import { TEXT_LINK } from '../../components/styles';
import { isLight, useCoverTone } from '../../lib/cover-tone';
import { textWidth } from '../../lib/title-size';
import { markCover } from '../../lib/view-transition';
import { type LibraryManga, type LibraryTab, categoryIdsOf } from '../library/library-utils';
import { chapterNumber } from '../manga/chapter-label';

/** Any more and the spines would be too thin to read. */
const MAX_BOOKS = 20;
/** Not every volume is printed in the same size. */
const HEIGHTS = [1, 0.94, 0.965, 0.92, 1.02, 0.955] as const;

/** The library as a shelf of spines, the last ones read first. The one pointed at shows its cover. */
export function BookShelf({
  mangas,
  tabs,
  featuredId,
}: {
  mangas: readonly LibraryManga[];
  tabs: readonly LibraryTab[];
  /** Already on the front page: at first, another one shows its cover. */
  featuredId: number | undefined;
}) {
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);

  const all = useMemo(() => {
    const read = (manga: LibraryManga) => Number(manga.latestReadChapter?.lastReadAt ?? 0);
    return mangas
      .filter((manga) => categoryId === null || categoryIdsOf(manga).includes(categoryId))
      .sort((a, b) => read(b) - read(a) || Number(b.inLibraryAt) - Number(a.inLibraryAt));
  }, [mangas, categoryId]);
  const books = all.slice(0, MAX_BOOKS);
  const open =
    books.find((manga) => manga.id === openId) ?? books.find((manga) => manga.id !== featuredId) ?? books[0];

  return (
    <section aria-labelledby="shelf-title">
      <div className="mb-7 flex flex-col gap-4 sm:mb-11 lg:flex-row lg:items-end lg:justify-between">
        <h2 id="shelf-title" className="title text-[5rem] sm:text-[7rem]">
          Tu estantería
        </h2>
        {tabs.length > 1 && (
          <div role="group" aria-label="Categoría" className="bleed no-scrollbar flex gap-3 overflow-x-auto lg:m-0 lg:p-0">
            <FilterChip active={categoryId === null} onClick={() => setCategoryId(null)}>
              Todo
            </FilterChip>
            {tabs.map((tab) => (
              <FilterChip key={tab.id} active={categoryId === tab.id} onClick={() => setCategoryId(tab.id)}>
                {tab.name}
              </FilterChip>
            ))}
          </div>
        )}
      </div>

      {open ? (
        <>
          <ul className="bleed no-scrollbar flex h-[20.5rem] items-end gap-0.75 overflow-x-auto border-b-[0.875rem] border-solid sm:h-[25rem]">
            {books.map((manga, index) => (
              <Book
                key={manga.id}
                manga={manga}
                height={HEIGHTS[index % HEIGHTS.length]!}
                open={manga === open}
                onOpen={setOpenId}
              />
            ))}
          </ul>
          <div className="mt-5 flex flex-wrap items-baseline gap-x-5 gap-y-1">
            <Link to={`/manga/${open.id}`} className="text-lg font-bold hover:text-obi">
              {open.title}
            </Link>
            <span className="font-medium text-soft">{progressOf(open)}</span>
            {open.firstUnreadChapter && (
              <Link to={`/manga/${open.id}/chapter/${open.firstUnreadChapter.id}`} className={TEXT_LINK}>
                Seguir
              </Link>
            )}
            {all.length > books.length && (
              <Link to={categoryId === null ? '/library' : `/library?categoria=${categoryId}`} className={`ml-auto ${TEXT_LINK}`}>
                Ver los {all.length}
              </Link>
            )}
          </div>
        </>
      ) : (
        <p className="text-muted">No hay mangas en esta categoría.</p>
      )}
    </section>
  );
}

function progressOf(manga: LibraryManga): string {
  const last = chapterNumber({ chapterNumber: manga.latestReadChapter?.chapterNumber ?? -1 });
  const left = manga.unreadCount === 0 ? 'Al día.' : `${manga.unreadCount} sin leer.`;
  return last === null ? left : `Vas por el ${last}. ${left}`;
}

const Book = memo(function Book({
  manga,
  height,
  open,
  onOpen,
}: {
  manga: LibraryManga;
  /** Share of the height of the shelf. */
  height: number;
  open: boolean;
  onOpen: (id: number) => void;
}) {
  const tone = useCoverTone(manga.thumbnailUrl);
  const total = chapterNumber({ chapterNumber: manga.latestUploadedChapter?.chapterNumber ?? -1 });

  const onClick = (event: MouseEvent<HTMLElement>) => {
    if (open) {
      markCover(event);
      return;
    }
    // On touch screens nothing has opened it yet: the first tap does.
    event.preventDefault();
    onOpen(manga.id);
  };

  return (
    // max-width moves too: lifted at once, a book that still grows would take the whole gap.
    <li
      className={`h-[calc((100%-0.875rem)*var(--book))] min-w-11 transition-[flex-grow,flex-shrink,flex-basis,max-width] duration-450 ease-out [--open:calc(12.5rem*var(--book))] sm:min-w-12 sm:[--open:calc(15.5rem*var(--book))] ${
        open ? 'max-w-(--open) flex-[0_0_var(--open)]' : 'max-w-20 flex-[1_1_0rem]'
      }`}
      style={{ '--book': height } as CSSProperties}
    >
      <Link
        to={`/manga/${manga.id}`}
        viewTransition={open}
        onClick={onClick}
        onPointerEnter={(event) => event.pointerType === 'mouse' && onOpen(manga.id)}
        onFocus={() => onOpen(manga.id)}
        aria-label={manga.title}
        className="relative block h-full overflow-hidden -outline-offset-4"
        style={{ backgroundColor: tone ?? '#3a3a3a', color: !tone || !isLight(tone) ? '#fff' : '#0b0b0b' }}
      >
        <span
          aria-hidden="true"
          className={`absolute inset-0 flex flex-col items-center shadow-[inset_5px_0_8px_-4px_rgb(255_255_255/0.35),inset_-8px_0_12px_-5px_rgb(0_0_0/0.5)] ${open ? 'invisible' : ''}`}
        >
          {manga.thumbnailUrl && (
            <img src={manga.thumbnailUrl} alt="" className="h-[21%] w-full flex-none object-cover object-[50%_25%]" />
          )}
          {/* Long titles are printed smaller, as on a real spine, and only then cut short. */}
          <span className="@container-size mt-3 flex min-h-0 w-full flex-1 justify-center">
            <span
              className="title max-h-full truncate text-[length:clamp(1.125rem,96cqh/var(--length),1.875rem)] leading-none [writing-mode:vertical-rl] sm:text-[length:clamp(1.125rem,96cqh/var(--length),2.125rem)]"
              style={{ '--length': textWidth(manga.title).toFixed(2) } as CSSProperties}
            >
              {manga.title}
            </span>
          </span>
          <span className="title py-3 text-xl sm:text-[1.4375rem]">{total}</span>
        </span>
        {open && manga.thumbnailUrl && (
          <span data-cover="" className="absolute inset-0 transition-opacity duration-300 starting:opacity-0">
            <img src={manga.thumbnailUrl} alt="" className="h-full w-full object-cover" />
          </span>
        )}
      </Link>
    </li>
  );
});

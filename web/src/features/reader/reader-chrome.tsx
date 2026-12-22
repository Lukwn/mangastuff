import { type PointerEvent, useMemo } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/icon';
import { iconButtonClass } from '../../components/styles';
import type { ChapterListItemFragment } from '../../graphql/generated/graphql';
import { rangeFill } from './range-fill';
import { ReaderSettingsPanel } from './reader-settings-panel';

interface ReaderChromeProps {
  visible: boolean;
  mangaId: number;
  mangaTitle: string;
  chapter: ChapterListItemFragment;
  /** All chapters of the manga (any order), for the quick chapter selector. */
  chapters: readonly ChapterListItemFragment[];
  /** First and last visible page: they differ on a double-page spread. */
  firstVisiblePage: number;
  currentPage: number;
  pageCount: number;
  previous: ChapterListItemFragment | undefined;
  next: ChapterListItemFragment | undefined;
  /** Right-to-left paged reading: the bottom bar mirrors (next chapter on the left). */
  rtl: boolean;
  settingsOpen: boolean;
  onToggleSettings: () => void;
  onSeek: (pageIndex: number) => void;
  onSelectChapter: (chapter: ChapterListItemFragment) => void;
  /** Any use of the controls: keeps them from auto-hiding mid-interaction. */
  onInteract: () => void;
}

const BAR =
  'fixed inset-x-0 z-20 from-black via-black/75 to-transparent text-white transition-[opacity,translate] duration-250 ease-out';

/** Pointer use of a control drops its focus, so Space / arrows go back to the reader. */
const blurAfterPointer = (event: PointerEvent<HTMLElement>) => event.currentTarget.blur();

export function ReaderChrome({
  visible,
  mangaId,
  mangaTitle,
  chapter,
  chapters,
  firstVisiblePage,
  currentPage,
  pageCount,
  previous,
  next,
  rtl,
  settingsOpen,
  onToggleSettings,
  onSeek,
  onSelectChapter,
  onInteract,
}: ReaderChromeProps) {
  const hidden = visible ? '' : 'pointer-events-none opacity-0';
  const pageLabel =
    pageCount === 0
      ? '—'
      : firstVisiblePage !== currentPage
        ? `${firstVisiblePage + 1}-${currentPage + 1} / ${pageCount}`
        : `${currentPage + 1} / ${pageCount}`;

  // Reading order, whatever order the query returned.
  const orderedChapters = useMemo(
    () => (chapters.length > 0 ? [...chapters].sort((a, b) => a.sourceOrder - b.sourceOrder) : [chapter]),
    [chapters, chapter],
  );

  return (
    <>
      <header
        className={`${BAR} top-0 bg-linear-to-b ${hidden} ${visible ? '' : '-translate-y-full'}`}
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
        onPointerDown={onInteract}
      >
        <div className="flex items-center gap-2 px-2 pt-2 pb-8 sm:gap-3 sm:px-4 sm:pt-3">
          <Link to={`/manga/${mangaId}`} aria-label="Volver a la ficha" className={iconButtonClass('glass', 'size-11')}>
            <Icon name="back" />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="truncate px-1 text-[0.9375rem] leading-tight font-bold">{mangaTitle}</p>
            <select
              aria-label="Capítulo"
              value={chapter.id}
              onChange={(event) => {
                const target = orderedChapters.find((item) => item.id === Number(event.target.value));
                if (target && target.id !== chapter.id) onSelectChapter(target);
              }}
              className="select max-w-full truncate rounded-md bg-transparent bg-position-[right_0.25rem_center] py-0.5 pr-6 pl-1 text-[0.8125rem] text-soft hover:text-white"
            >
              {orderedChapters.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                  {item.isRead && item.id !== chapter.id ? ' ✓' : ''}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            aria-expanded={settingsOpen}
            aria-label="Ajustes"
            title="Ajustes de lectura"
            onClick={(event) => {
              onToggleSettings();
              // Pointer clicks drop focus, or Space would press this button instead of
              // turning the page. Keyboard activation (detail 0) keeps it.
              if (event.detail > 0) event.currentTarget.blur();
            }}
            className={iconButtonClass(settingsOpen ? 'primary' : 'glass', 'size-11')}
          >
            <Icon name={settingsOpen ? 'close' : 'tune'} />
          </button>
        </div>
        {settingsOpen && (
          <div className="absolute inset-x-2 top-[calc(4rem+env(safe-area-inset-top))] max-h-[calc(100dvh-9rem)] overflow-y-auto overscroll-contain rounded-2xl bg-surface p-5 shadow-pop sm:right-4 sm:left-auto sm:w-96">
            <ReaderSettingsPanel mangaId={mangaId} />
          </div>
        )}
      </header>

      <footer
        className={`${BAR} bottom-0 bg-linear-to-t ${hidden} ${visible ? '' : 'translate-y-full'}`}
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        onPointerDown={onInteract}
      >
        <div
          className={`mx-auto flex max-w-5xl items-center gap-3 px-2 pt-10 pb-2 sm:gap-4 sm:px-4 sm:pb-4 ${rtl ? 'flex-row-reverse' : ''}`}
        >
          <ChapterLink mangaId={mangaId} chapter={previous} label="Anterior" icon={rtl ? 'right' : 'left'} />
          <div className={`flex min-w-0 flex-1 items-center gap-3 sm:gap-4 ${rtl ? 'flex-row-reverse' : ''}`}>
            <input
              type="range"
              aria-label="Página"
              min={0}
              max={Math.max(pageCount - 1, 0)}
              value={currentPage}
              disabled={pageCount <= 1}
              dir={rtl ? 'rtl' : 'ltr'}
              onChange={(event) => onSeek(Number(event.target.value))}
              onPointerUp={blurAfterPointer}
              className="range min-w-0 flex-1"
              style={rangeFill(currentPage, 0, pageCount - 1, rtl)}
            />
            <span className="shrink-0 text-sm font-semibold tabular-nums" data-testid="page-indicator">
              {pageLabel}
            </span>
          </div>
          <ChapterLink mangaId={mangaId} chapter={next} label="Siguiente" icon={rtl ? 'left' : 'right'} />
        </div>
      </footer>
    </>
  );
}

function ChapterLink({
  mangaId,
  chapter,
  label,
  icon,
}: {
  mangaId: number;
  chapter: ChapterListItemFragment | undefined;
  label: string;
  /** The side it is on, which depends on the reading direction. */
  icon: 'left' | 'right';
}) {
  const className = iconButtonClass('glass', `h-11 min-w-11 gap-1 text-sm sm:px-4 ${icon === 'right' ? 'flex-row-reverse' : ''}`);
  const content = (
    <>
      <Icon name={icon} />
      <span className="max-sm:sr-only">{label}</span>
    </>
  );
  return chapter ? (
    <Link to={`/manga/${mangaId}/chapter/${chapter.id}`} replace title={chapter.name} className={className}>
      {content}
    </Link>
  ) : (
    <span className={`${className} pointer-events-none opacity-30`}>{content}</span>
  );
}

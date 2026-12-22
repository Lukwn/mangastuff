import { type PointerEvent, useMemo } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/icon';
import { iconButtonClass } from '../../components/styles';
import { liquidGlass } from '../../lib/liquid-glass';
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

const BAR = 'pointer-events-none fixed inset-x-0 z-20 text-white';

/**
 * Pane of the controls, darker than elsewhere: under it there is usually white paper. Each
 * one fades by itself, because glass shows nothing inside a parent that is not opaque.
 */
const PANE =
  'glass relative rounded-full [--glass-blur:9px] [--glass-tint:rgb(12_12_20/0.62)] transition-[opacity,translate] duration-350 ease-out';

const paneClass = (visible: boolean, away: string) =>
  `${PANE} ${visible ? 'pointer-events-auto' : `pointer-events-none opacity-0 ${away}`}`;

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
  const top = paneClass(visible, '-translate-y-full');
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
        className={`${BAR} top-0`}
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
        onPointerDown={onInteract}
      >
        <div className="flex items-center justify-between gap-2 px-2 pt-2 sm:gap-3 sm:px-4 sm:pt-4">
          <Link
            ref={liquidGlass}
            to={`/manga/${mangaId}`}
            aria-label="Volver a la ficha"
            className={`flex size-13 shrink-0 items-center justify-center hover:text-accent-text ${top}`}
          >
            <Icon name="back" />
          </Link>
          <div ref={liquidGlass} className={`min-w-0 px-5 py-2 text-center ${top}`}>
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
            ref={liquidGlass}
            className={`flex size-13 shrink-0 items-center justify-center hover:text-accent-text ${top}`}
          >
            <Icon name={settingsOpen ? 'close' : 'tune'} />
          </button>
        </div>
        {settingsOpen && (
          <div
            ref={liquidGlass}
            className="glass glass-thick pointer-events-auto absolute inset-x-2 [--glass-tint:rgb(14_14_23/0.84)] top-[calc(4.25rem+env(safe-area-inset-top))] rounded-[1.75rem] transition-[opacity,scale] duration-350 ease-spring sm:top-20 sm:right-4 sm:left-auto sm:w-96 sm:origin-top-right starting:scale-90 starting:opacity-0"
          >
            <div className="max-h-[calc(100dvh-10rem)] overflow-y-auto overscroll-contain rounded-[inherit] p-5">
              <ReaderSettingsPanel mangaId={mangaId} />
            </div>
          </div>
        )}
      </header>

      <footer
        className={`${BAR} bottom-0 px-2 sm:px-4`}
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        onPointerDown={onInteract}
      >
        <div
          ref={liquidGlass}
          className={`mx-auto flex max-w-3xl items-center gap-2 p-1.5 sm:gap-3 ${paneClass(visible, 'translate-y-full')} ${rtl ? 'flex-row-reverse' : ''}`}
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
  const className = iconButtonClass('ghost', `h-11 min-w-11 text-white hover:bg-white/14 gap-1 text-sm sm:px-4 ${icon === 'right' ? 'flex-row-reverse' : ''}`);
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

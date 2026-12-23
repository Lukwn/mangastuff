import { type PointerEvent, type ReactNode, useMemo } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/icon';
import { iconButtonClass } from '../../components/styles';
import type { ChapterListItemFragment } from '../../graphql/generated/graphql';
import { rangeFill } from './range-fill';
import type { ReaderLocationState } from './reader-location';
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
  onCut: () => void;
  /** Undefined until the manga has loaded. */
  onCast: (() => void) | undefined;
  /** Clippings cut in this session. */
  clipCount: number;
  onSeek: (pageIndex: number) => void;
  onSelectChapter: (chapter: ChapterListItemFragment) => void;
  /** Any use of the controls: keeps them from auto-hiding mid-interaction. */
  onInteract: () => void;
  /** Read inside the issue: the way back goes to it instead of to the manga. */
  onBack: (() => void) | undefined;
  /** Router state of the previous and next chapter. */
  linkState: ReaderLocationState | undefined;
  /** The edge of the issue, over the bottom strip. */
  edge: ReactNode;
}

const BAR = 'pointer-events-none fixed inset-x-0 z-20 text-white';

/** Blocks of ink cut out of the page: two at the top corners and a strip along the bottom. */
const blockClass = (visible: boolean, away: string) =>
  `bg-ground transition-[opacity,translate] duration-300 ease-out ${
    visible ? 'pointer-events-auto' : `pointer-events-none opacity-0 ${away}`
  }`;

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
  onCut,
  onCast,
  clipCount,
  onSeek,
  onSelectChapter,
  onInteract,
  onBack,
  linkState,
  edge,
}: ReaderChromeProps) {
  const top = `${blockClass(visible, '-translate-y-full')} h-[calc(4.25rem+env(safe-area-inset-top))] pt-[env(safe-area-inset-top)]`;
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
      <header className={`${BAR} top-0`} onPointerDown={onInteract}>
        <div className="flex justify-between">
          <div className={`flex min-w-0 items-center pr-5 max-sm:flex-1 sm:pr-8 ${top}`}>
            <Link
              to={onBack ? '/numero' : `/manga/${mangaId}`}
              aria-label={onBack ? 'Volver al número' : 'Volver a la ficha'}
              onClick={(event) => {
                if (!onBack || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                onBack();
              }}
              className="flex h-full w-14 shrink-0 items-center justify-center hover:text-obi sm:w-17"
            >
              <Icon name="back" />
            </Link>
            <div className="min-w-0">
              <p className="title truncate pt-1 text-[1.625rem] leading-none sm:text-[1.75rem]">{mangaTitle}</p>
              <select
                aria-label="Capítulo"
                value={chapter.id}
                onChange={(event) => {
                  const target = orderedChapters.find((item) => item.id === Number(event.target.value));
                  if (target && target.id !== chapter.id) onSelectChapter(target);
                }}
                className="select max-w-full truncate bg-transparent bg-position-[right_0.25rem_center] py-0.5 pr-6 text-[0.8125rem] text-soft hover:text-white"
              >
                {orderedChapters.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.isRead && item.id !== chapter.id ? ' ✓' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex shrink-0">
            <button
              type="button"
              data-cut-button=""
              aria-label="Recortar"
              title="Recortar (R)"
              disabled={pageCount === 0}
              onClick={(event) => {
                if (event.detail > 0) event.currentTarget.blur();
                onCut();
              }}
              className={`relative flex w-14 shrink-0 items-center justify-center hover:text-obi sm:w-17 ${top}`}
            >
              <Icon name="cut" />
              {clipCount > 0 && (
                <span
                  key={clipCount}
                  data-testid="clip-count"
                  className="absolute top-[calc(0.75rem+env(safe-area-inset-top))] right-1.5 bg-obi px-1.5 text-[0.6875rem] leading-4 font-bold text-ground tabular-nums transition-[scale] duration-300 ease-out starting:scale-150"
                >
                  {clipCount}
                </span>
              )}
            </button>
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
              className={`flex w-14 shrink-0 items-center justify-center hover:text-obi sm:w-17 ${top}`}
            >
              <Icon name={settingsOpen ? 'close' : 'tune'} />
            </button>
          </div>
        </div>
        {settingsOpen && (
          <div className="pointer-events-auto absolute top-full right-0 w-full bg-ground transition-[opacity,translate] duration-200 ease-out sm:w-104 starting:-translate-y-3 starting:opacity-0">
            <div className="max-h-[calc(100dvh-8.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain p-5 sm:p-6">
              <ReaderSettingsPanel mangaId={mangaId} onCast={onCast} />
            </div>
          </div>
        )}
      </header>

      <footer className={`${BAR} bottom-0`} onPointerDown={onInteract}>
        {edge && <div className={blockClass(visible, 'translate-y-full')}>{edge}</div>}
        <div
          className={`flex h-[calc(4.25rem+env(safe-area-inset-bottom))] items-center gap-2 px-2 pb-[env(safe-area-inset-bottom)] sm:gap-5 sm:px-4 ${blockClass(visible, 'translate-y-full')} ${rtl ? 'flex-row-reverse' : ''}`}
        >
          <ChapterLink mangaId={mangaId} chapter={previous} state={linkState} label="Anterior" icon={rtl ? 'right' : 'left'} />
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
            <span className="title shrink-0 text-2xl tabular-nums" data-testid="page-indicator">
              {pageLabel}
            </span>
          </div>
          <ChapterLink mangaId={mangaId} chapter={next} state={linkState} label="Siguiente" icon={rtl ? 'left' : 'right'} />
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
  state,
}: {
  mangaId: number;
  chapter: ChapterListItemFragment | undefined;
  label: string;
  /** The side it is on, which depends on the reading direction. */
  icon: 'left' | 'right';
  state: ReaderLocationState | undefined;
}) {
  const className = iconButtonClass('ghost', `h-11 min-w-11 text-white hover:bg-transparent hover:text-obi gap-1 text-sm sm:px-4 ${icon === 'right' ? 'flex-row-reverse' : ''}`);
  const content = (
    <>
      <Icon name={icon} />
      <span className="max-sm:sr-only">{label}</span>
    </>
  );
  return chapter ? (
    <Link to={`/manga/${mangaId}/chapter/${chapter.id}`} replace state={state} title={chapter.name} className={className}>
      {content}
    </Link>
  ) : (
    <span className={`${className} pointer-events-none opacity-30`}>{content}</span>
  );
}

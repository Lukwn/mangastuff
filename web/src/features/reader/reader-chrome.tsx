import { type PointerEvent, useMemo } from 'react';
import { Link } from 'react-router';
import type { ChapterListItemFragment } from '../../graphql/generated/graphql';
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

const BAR = 'fixed inset-x-0 z-20 bg-black/85 backdrop-blur transition-[opacity,transform] duration-200';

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
        className={`${BAR} top-0 border-b border-neutral-900 ${hidden} ${visible ? '' : '-translate-y-full'}`}
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
        onPointerDown={onInteract}
      >
        <div className="mx-auto flex max-w-4xl items-center gap-2 px-2 py-2 sm:gap-3 sm:px-3">
          <Link
            to={`/manga/${mangaId}`}
            aria-label="Volver a la ficha"
            className="flex size-10 shrink-0 items-center justify-center rounded-md text-lg text-neutral-300 hover:bg-neutral-800 hover:text-white"
          >
            ←
          </Link>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{mangaTitle}</p>
            <select
              aria-label="Capítulo"
              value={chapter.id}
              onChange={(event) => {
                const target = orderedChapters.find((item) => item.id === Number(event.target.value));
                if (target && target.id !== chapter.id) onSelectChapter(target);
              }}
              className="-ml-1 max-w-full truncate rounded bg-transparent px-1 text-xs text-neutral-400 hover:text-neutral-100 focus:text-neutral-100"
            >
              {orderedChapters.map((item) => (
                <option key={item.id} value={item.id} className="bg-neutral-900 text-neutral-100">
                  {item.name}
                  {item.isRead && item.id !== chapter.id ? ' ✓' : ''}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            aria-expanded={settingsOpen}
            onClick={(event) => {
              onToggleSettings();
              // Pointer clicks drop focus, or Space would press this button instead of
              // turning the page. Keyboard activation (detail 0) keeps it.
              if (event.detail > 0) event.currentTarget.blur();
            }}
            className={`rounded-md px-3 py-1.5 text-sm ${
              settingsOpen ? 'bg-neutral-700 text-white' : 'text-neutral-300 hover:bg-neutral-800 hover:text-white'
            }`}
          >
            Ajustes
          </button>
        </div>
        {settingsOpen && (
          <div className="mx-auto max-h-[70dvh] max-w-4xl overflow-y-auto border-t border-neutral-900 px-4 py-4">
            <div className="ml-auto max-w-sm">
              <ReaderSettingsPanel mangaId={mangaId} />
            </div>
          </div>
        )}
      </header>

      <footer
        className={`${BAR} bottom-0 border-t border-neutral-900 ${hidden} ${visible ? '' : 'translate-y-full'}`}
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        onPointerDown={onInteract}
      >
        <div
          className={`mx-auto flex max-w-4xl flex-col gap-1.5 px-3 py-2 text-sm sm:flex-row sm:items-center sm:gap-3 ${
            rtl ? 'sm:flex-row-reverse' : ''
          }`}
        >
          <div className={`flex min-w-0 flex-1 items-center gap-3 sm:order-2 ${rtl ? 'flex-row-reverse' : ''}`}>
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
              className="h-8 min-w-0 flex-1 accent-neutral-200 sm:h-auto"
            />
            <span className="shrink-0 tabular-nums text-neutral-300" data-testid="page-indicator">
              {pageLabel}
            </span>
          </div>
          <div
            className={`flex items-center justify-between gap-2 sm:contents ${rtl ? 'flex-row-reverse' : ''}`}
          >
            <ChapterLink
              mangaId={mangaId}
              chapter={previous}
              label={rtl ? 'Anterior ›' : '‹ Anterior'}
              className="sm:order-1"
            />
            <ChapterLink
              mangaId={mangaId}
              chapter={next}
              label={rtl ? '‹ Siguiente' : 'Siguiente ›'}
              className="sm:order-3"
            />
          </div>
        </div>
      </footer>
    </>
  );
}

function ChapterLink({
  mangaId,
  chapter,
  label,
  className = '',
}: {
  mangaId: number;
  chapter: ChapterListItemFragment | undefined;
  label: string;
  className?: string;
}) {
  if (!chapter) {
    return (
      <span className={`min-w-24 shrink-0 px-2 py-1.5 text-center text-neutral-700 sm:w-24 sm:py-1 ${className}`}>
        {label}
      </span>
    );
  }
  return (
    <Link
      to={`/manga/${mangaId}/chapter/${chapter.id}`}
      replace
      title={chapter.name}
      className={`min-w-24 shrink-0 rounded-md px-2 py-1.5 text-center text-neutral-300 hover:bg-neutral-800 hover:text-white sm:w-24 sm:py-1 ${className}`}
    >
      {label}
    </Link>
  );
}

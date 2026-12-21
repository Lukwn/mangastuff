import { Link } from 'react-router';
import type { ChapterListItemFragment } from '../../graphql/generated/graphql';
import { ReaderSettingsPanel } from './reader-settings-panel';

interface ReaderChromeProps {
  visible: boolean;
  mangaId: number;
  mangaTitle: string;
  chapterName: string;
  currentPage: number;
  pageCount: number;
  previous: ChapterListItemFragment | undefined;
  next: ChapterListItemFragment | undefined;
  /** Right-to-left paged reading: the bottom bar mirrors (next chapter on the left). */
  rtl: boolean;
  settingsOpen: boolean;
  onToggleSettings: () => void;
}

const BAR = 'fixed inset-x-0 z-20 bg-black/85 backdrop-blur transition-[opacity,transform] duration-200';

export function ReaderChrome({
  visible,
  mangaId,
  mangaTitle,
  chapterName,
  currentPage,
  pageCount,
  previous,
  next,
  rtl,
  settingsOpen,
  onToggleSettings,
}: ReaderChromeProps) {
  const hidden = visible ? '' : 'pointer-events-none opacity-0';
  const progress = pageCount > 0 ? ((currentPage + 1) / pageCount) * 100 : 0;

  return (
    <>
      <header
        className={`${BAR} top-0 border-b border-neutral-900 ${hidden} ${visible ? '' : '-translate-y-full'}`}
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <div className="mx-auto flex max-w-4xl items-center gap-3 px-3 py-2">
          <Link
            to={`/manga/${mangaId}`}
            aria-label="Volver a la ficha"
            className="rounded-md px-2 py-1 text-lg text-neutral-300 hover:bg-neutral-800 hover:text-white"
          >
            ←
          </Link>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{mangaTitle}</p>
            <p className="truncate text-xs text-neutral-400">{chapterName}</p>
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
          <div className="mx-auto max-w-4xl border-t border-neutral-900 px-4 py-4">
            <div className="ml-auto max-w-sm">
              <ReaderSettingsPanel mangaId={mangaId} />
            </div>
          </div>
        )}
      </header>

      <footer
        className={`${BAR} bottom-0 border-t border-neutral-900 ${hidden} ${visible ? '' : 'translate-y-full'}`}
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className={`flex h-0.5 bg-neutral-900 ${rtl ? 'justify-end' : ''}`}>
          <div className="h-full bg-neutral-300 transition-[width]" style={{ width: `${progress}%` }} />
        </div>
        <div
          className={`mx-auto flex max-w-4xl items-center justify-between gap-3 px-3 py-2 text-sm ${
            rtl ? 'flex-row-reverse' : ''
          }`}
        >
          <ChapterLink mangaId={mangaId} chapter={previous} label={rtl ? 'Anterior ›' : '‹ Anterior'} />
          <span className="tabular-nums text-neutral-300">
            {pageCount > 0 ? `${currentPage + 1} / ${pageCount}` : '—'}
          </span>
          <ChapterLink mangaId={mangaId} chapter={next} label={rtl ? '‹ Siguiente' : 'Siguiente ›'} />
        </div>
      </footer>
    </>
  );
}

function ChapterLink({
  mangaId,
  chapter,
  label,
}: {
  mangaId: number;
  chapter: ChapterListItemFragment | undefined;
  label: string;
}) {
  if (!chapter) {
    return <span className="w-24 px-2 py-1 text-neutral-700">{label}</span>;
  }
  return (
    <Link
      to={`/manga/${mangaId}/chapter/${chapter.id}`}
      replace
      title={chapter.name}
      className="w-24 rounded-md px-2 py-1 text-neutral-300 hover:bg-neutral-800 hover:text-white"
    >
      {label}
    </Link>
  );
}

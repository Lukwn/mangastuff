import { memo } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/icon';
import { buttonClass, iconButtonClass } from '../../components/styles';
import type { ChapterListItemFragment } from '../../graphql/generated/graphql';
import type { DownloadQueueItem } from '../downloads/download-queries';
import { chapterNumber, chapterTitle } from './chapter-label';
import { formatUploadDate } from './chapter-utils';

type RowActions = Pick<
  ChapterRowProps,
  | 'onToggleActions'
  | 'onToggleRead'
  | 'onToggleBookmark'
  | 'onMarkPreviousRead'
  | 'onDownload'
  | 'onCancelDownload'
  | 'onDeleteDownload'
>;

/** What the rows of a manga share, whichever way they are listed. */
export interface RowWiring extends RowActions {
  mangaId: number;
  nextChapterId: number | undefined;
  queuedByChapter: ReadonlyMap<number, DownloadQueueItem>;
  openActions: number | null;
  /** Reading position of the first unread chapter. */
  firstUnreadOrder: number;
  canDownload: boolean;
}

export function ChapterRows({
  chapters,
  columns,
  wiring,
}: {
  chapters: readonly ChapterListItemFragment[];
  columns: 1 | 2;
  wiring: RowWiring;
}) {
  const { nextChapterId, queuedByChapter, openActions, firstUnreadOrder, ...shared } = wiring;
  return (
    <ul className={`grid grid-cols-1 border-b border-line ${columns === 2 ? 'lg:grid-cols-2 lg:gap-x-15' : ''}`}>
      {chapters.map((chapter) => (
        <ChapterRow
          key={chapter.id}
          {...shared}
          chapter={chapter}
          isNext={chapter.id === nextChapterId}
          queueItem={queuedByChapter.get(chapter.id)}
          actionsOpen={openActions === chapter.id}
          hasUnreadBefore={firstUnreadOrder < chapter.sourceOrder}
        />
      ))}
    </ul>
  );
}

interface ChapterRowProps {
  mangaId: number;
  chapter: ChapterListItemFragment;
  isNext: boolean;
  queueItem: DownloadQueueItem | undefined;
  actionsOpen: boolean;
  hasUnreadBefore: boolean;
  canDownload: boolean;
  onToggleActions: (id: number) => void;
  onToggleRead: (chapter: ChapterListItemFragment) => void;
  onToggleBookmark: (chapter: ChapterListItemFragment) => void;
  onMarkPreviousRead: (chapter: ChapterListItemFragment) => void;
  onDownload: (id: number) => void;
  onCancelDownload: (id: number) => void;
  onDeleteDownload: (id: number) => void;
}

const ChapterRow = memo(function ChapterRow({
  mangaId,
  chapter,
  isNext,
  queueItem,
  actionsOpen,
  hasUnreadBefore,
  canDownload,
  onToggleActions,
  onToggleRead,
  onToggleBookmark,
  onMarkPreviousRead,
  onDownload,
  onCancelDownload,
  onDeleteDownload,
}: ChapterRowProps) {
  const date = formatUploadDate(chapter.uploadDate);
  const inProgress = !chapter.isRead && chapter.lastPageRead > 0;
  const progress = inProgress
    ? chapter.pageCount > 0
      ? `Página ${chapter.lastPageRead + 1} de ${chapter.pageCount}`
      : `Página ${chapter.lastPageRead + 1}`
    : null;
  const number = chapterNumber(chapter);
  const title = chapterTitle(chapter);
  const meta = [title && date, chapter.scanlator].filter(Boolean).join(', ');

  const isQueued = queueItem?.state === 'QUEUED' || queueItem?.state === 'DOWNLOADING';
  const isError = queueItem?.state === 'ERROR';
  const downloadPercent =
    queueItem?.state === 'DOWNLOADING' ? `${Math.round(Math.min(1, Math.max(0, queueItem.progress)) * 100)}%` : '…';

  const readFraction = inProgress && chapter.pageCount > 0 ? (chapter.lastPageRead + 1) / chapter.pageCount : 0;

  return (
    // content-visibility: rows off screen skip layout/paint (long chapter lists).
    <li
      data-testid="chapter-row"
      data-read={chapter.isRead}
      className={`border-t transition-colors [contain-intrinsic-size:auto_5.5rem] [content-visibility:auto] ${
        isNext ? 'border-fg bg-fg text-ground' : 'border-line'
      }`}
    >
      <div className={`flex items-center gap-0.5 ${isNext ? '[&_button]:text-ground [&_button]:hover:bg-black/12' : ''}`}>
        <Link
          to={`/manga/${mangaId}/chapter/${chapter.id}`}
          aria-label={isNext ? `Siguiente: ${chapter.name}` : chapter.name}
          className={`group/row grid min-w-0 flex-1 grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-3 pt-3.5 pb-3 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-4 ${
            isNext ? 'pl-3 sm:pl-4' : chapter.isRead ? 'text-white/45' : ''
          }`}
        >
          <span
            className={`title transition-colors ${number && number.length > 4 ? 'text-[2.5rem] sm:text-[3.25rem]' : 'text-[3.5rem] sm:text-[4.25rem]'} ${
              isNext ? '' : 'group-hover/row:text-obi'
            }`}
          >
            {number ?? '—'}
          </span>
          <span className="min-w-0">
            <span className="flex items-center gap-2">
              {chapter.isBookmarked && (
                <span role="img" aria-label="Marcador" className={isNext ? '' : 'text-obi'}>
                  <Icon name="bookmark" filled className="size-4" />
                </span>
              )}
              <span className={`truncate font-semibold ${title ? '' : isNext ? 'text-black/65' : 'text-muted'}`}>
                {title || date}
              </span>
            </span>
            {(progress ?? meta) && (
              <span className={`mt-0.5 block truncate text-sm ${isNext ? 'text-black/65' : 'text-faint'}`}>
                {progress ?? meta}
              </span>
            )}
            {readFraction > 0 && (
              <span aria-hidden="true" className={`mt-2 block h-1 max-w-52 ${isNext ? 'bg-black/18' : 'bg-edge'}`}>
                <span
                  className={`block h-full ${isNext ? 'bg-ground' : 'bg-obi'}`}
                  style={{ width: `${readFraction * 100}%` }}
                />
              </span>
            )}
          </span>
        </Link>

        {chapter.isDownloaded && !queueItem ? (
          <span
            role="img"
            aria-label="Descargado"
            title="Descargado en el servidor"
            className={`flex size-10 shrink-0 items-center justify-center ${isNext ? '' : 'text-ok'}`}
          >
            <Icon name="check" className="size-4.5" />
          </span>
        ) : !canDownload ? null : isQueued ? (
          <button
            type="button"
            onClick={() => onCancelDownload(chapter.id)}
            aria-label={`Cancelar descarga de ${chapter.name}`}
            title="Cancelar descarga"
            className={iconButtonClass('ghost', 'size-10 text-xs text-fg tabular-nums')}
          >
            {downloadPercent}
          </button>
        ) : isError ? (
          <button
            type="button"
            onClick={() => onDownload(chapter.id)}
            aria-label={`Reintentar descarga de ${chapter.name}`}
            title="Error al descargar · Reintentar"
            className={iconButtonClass('ghost', 'size-10 text-danger')}
          >
            <Icon name="alert" className="size-4.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onDownload(chapter.id)}
            aria-label={`Descargar ${chapter.name}`}
            title="Descargar en el servidor"
            className={iconButtonClass()}
          >
            <Icon name="download" className="size-4.5" />
          </button>
        )}

        <button
          type="button"
          aria-expanded={actionsOpen}
          aria-label={`Acciones de ${chapter.name}`}
          onClick={() => onToggleActions(chapter.id)}
          className={iconButtonClass()}
        >
          <Icon name="more" />
        </button>
      </div>
      {actionsOpen && (
        <div className={`flex flex-wrap gap-2 pb-4 ${isNext ? 'px-4 [&_button]:bg-black/12' : ''}`}>
          <ActionButton onClick={() => onToggleRead(chapter)}>
            {chapter.isRead ? 'Marcar como no leído' : 'Marcar como leído'}
          </ActionButton>
          {hasUnreadBefore && (
            <ActionButton onClick={() => onMarkPreviousRead(chapter)}>Marcar anteriores como leídos</ActionButton>
          )}
          <ActionButton onClick={() => onToggleBookmark(chapter)}>
            {chapter.isBookmarked ? 'Quitar marcador' : 'Añadir marcador'}
          </ActionButton>
          {!canDownload ? null : chapter.isDownloaded ? (
            <ActionButton onClick={() => onDeleteDownload(chapter.id)}>Borrar descarga</ActionButton>
          ) : isQueued ? (
            <ActionButton onClick={() => onCancelDownload(chapter.id)}>Cancelar descarga</ActionButton>
          ) : (
            <ActionButton onClick={() => onDownload(chapter.id)}>Descargar capítulo</ActionButton>
          )}
        </div>
      )}
    </li>
  );
});

export function ActionButton({
  onClick,
  disabled = false,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  children: string;
}) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={buttonClass('secondary', 'sm')}>
      {children}
    </button>
  );
}

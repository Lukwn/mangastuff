import { useMutation } from '@tanstack/react-query';
import { type KeyboardEvent, useEffect, useRef } from 'react';
import { ErrorText } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { buttonClass, iconButtonClass } from '../../components/styles';
import { downloadClip } from './clip-download';
import type { Clip } from './clips-api';

interface ClipViewerProps {
  /** The list being walked through (the filtered wall). */
  clips: readonly Clip[];
  id: string;
  onShow: (id: string) => void;
  onClose: () => void;
  onRead: (clip: Clip) => void;
  onRemove: (clip: Clip) => void;
}

/** One clipping on black, full screen. */
export function ClipViewer({ clips, id, onShow, onClose, onRead, onRemove }: ClipViewerProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
      dialog.focus();
    }
  }, []);
  // `always`: without network it must fail with its message, not wait to be back online.
  const download = useMutation({ mutationFn: downloadClip, networkMode: 'always' });

  const index = clips.findIndex((clip) => clip.id === id);
  const clip = clips[index];
  if (!clip) return null;
  // Only of the clipping it was asked for.
  const ofThis = download.variables?.id === clip.id;
  const downloading = ofThis && download.isPending;

  const step = (delta: number) => onShow(clips[(index + delta + clips.length) % clips.length]!.id);
  // Closed through the dialog itself, which gives the focus back to the clipping.
  const close = () => ref.current?.close();
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowLeft') step(-1);
    else if (event.key === 'ArrowRight') step(1);
    else return;
    event.preventDefault();
  };

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      onClose={onClose}
      onKeyDown={onKeyDown}
      aria-label={`Recorte de ${clip.mangaTitle}`}
      className="m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-black text-fg outline-none transition-opacity duration-200 backdrop:bg-black starting:opacity-0"
    >
      <div className="relative grid h-full grid-cols-1 grid-rows-[minmax(0,1fr)_auto] min-[900px]:grid-cols-[minmax(0,1fr)_23.75rem] min-[900px]:grid-rows-1">
        <div
          className="flex min-h-0 min-w-0 items-center justify-center px-3.5 pt-[calc(4.25rem+env(safe-area-inset-top))] pb-3.5 min-[900px]:p-9"
          onClick={(event) => {
            if (event.target === event.currentTarget) close();
          }}
        >
          <img
            key={clip.id}
            src={clip.imageUrl}
            alt={`${clip.mangaTitle}, ${clip.chapterName}, página ${clip.page + 1}`}
            className="h-full min-h-0 w-full object-contain transition-[scale,opacity] duration-300 ease-out starting:scale-95 starting:opacity-0"
          />
        </div>
        <div className="min-w-0 bg-ground px-(--gutter) pt-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] min-[900px]:flex min-[900px]:flex-col min-[900px]:justify-end min-[900px]:overflow-y-auto min-[900px]:px-10 min-[900px]:pt-24 min-[900px]:pb-10">
          <h2 className="title text-[2.75rem] break-words min-[900px]:text-[4.75rem]">{clip.mangaTitle}</h2>
          <p className="pt-2 pb-4 text-muted">
            {clip.chapterName}, página {clip.page + 1}
          </p>
          <div className="flex flex-wrap gap-2.5 min-[900px]:flex-col">
            <button
              type="button"
              onClick={() => {
                close();
                onRead(clip);
              }}
              className={buttonClass('primary', 'md', 'min-[900px]:h-14 min-[900px]:text-base')}
            >
              Leer desde aquí
            </button>
            {/* Not `disabled`: a focused disabled button would swallow the arrow keys. */}
            <button
              type="button"
              aria-disabled={downloading}
              onClick={() => {
                if (!downloading) download.mutate(clip);
              }}
              className={buttonClass('secondary', 'md', 'min-[900px]:h-14 min-[900px]:text-base')}
            >
              {downloading ? 'Descargando…' : 'Descargar'}
            </button>
            <button
              type="button"
              onClick={() => {
                close();
                onRemove(clip);
              }}
              className={buttonClass('secondary', 'md', 'min-[900px]:h-14 min-[900px]:text-base')}
            >
              Quitar recorte
            </button>
          </div>
          {ofThis && download.isError && (
            <div className="pt-3">
              <ErrorText>No se pudo descargar el recorte: {download.error.message}</ErrorText>
            </div>
          )}
        </div>
        {clips.length > 1 && (
          <div className="absolute top-[env(safe-area-inset-top)] left-0 flex bg-ground min-[900px]:right-[23.75rem] min-[900px]:left-auto">
            <button type="button" onClick={() => step(-1)} aria-label="Anterior" className={iconButtonClass('ghost', 'size-15')}>
              <Icon name="left" />
            </button>
            <button type="button" onClick={() => step(1)} aria-label="Siguiente" className={iconButtonClass('ghost', 'size-15')}>
              <Icon name="right" />
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={close}
          aria-label="Cerrar"
          className={iconButtonClass('ghost', 'absolute top-[env(safe-area-inset-top)] right-0 size-15 bg-ground')}
        >
          <Icon name="close" />
        </button>
      </div>
    </dialog>
  );
}

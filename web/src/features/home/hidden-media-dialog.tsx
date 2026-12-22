import { useEffect, useRef } from 'react';
import { useSetHidden } from './recommendation-queries';

/** Mangas marked as «No me interesa», to bring them back. */
export function HiddenMediaDialog({ hidden, onClose }: { hidden: ReadonlyMap<number, string>; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const setHidden = useSetHidden();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const items = [...hidden].sort((a, b) => a[1].localeCompare(b[1]));

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
      aria-labelledby="hidden-media-title"
      className="m-0 mt-auto w-full max-w-none rounded-t-2xl rounded-b-none border border-x-0 border-b-0 border-neutral-800 bg-neutral-950 p-0 pb-[env(safe-area-inset-bottom)] text-neutral-100 backdrop:bg-black/70 sm:m-auto sm:w-[min(26rem,calc(100vw-2rem))] sm:rounded-xl sm:border sm:pb-0"
    >
      <div className="space-y-4 p-5">
        <div>
          <h2 id="hidden-media-title" className="text-lg font-semibold">
            No me interesan
          </h2>
          <p className="text-sm text-neutral-400">No aparecen en Descubrir, ni aquí ni en la app.</p>
        </div>
        {items.length === 0 ? (
          <p className="text-sm text-neutral-500">No queda ninguno.</p>
        ) : (
          <ul className="max-h-[50dvh] space-y-1 overflow-y-auto">
            {items.map(([id, title]) => (
              <li key={id} className="flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-neutral-900">
                <span className="min-w-0 flex-1 truncate text-sm" title={title}>
                  {title}
                </span>
                <button
                  type="button"
                  aria-label={`Volver a mostrar ${title}`}
                  onClick={() => setHidden.mutate({ id, title, hide: false })}
                  className="shrink-0 rounded-md border border-neutral-700 px-2.5 py-1 text-xs text-neutral-200 hover:bg-neutral-800"
                >
                  Volver a mostrar
                </button>
              </li>
            ))}
          </ul>
        )}
        {setHidden.isError && (
          <p role="alert" className="text-sm text-red-400">
            No se pudo guardar: {setHidden.error.message}
          </p>
        )}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-4 py-2 text-sm text-neutral-300 hover:bg-neutral-900 hover:text-white"
          >
            Cerrar
          </button>
        </div>
      </div>
    </dialog>
  );
}

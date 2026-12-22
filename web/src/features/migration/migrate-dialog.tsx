import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { MangaDetailFragment } from '../../graphql/generated/graphql';
import type { SourceManga } from '../browse/browse-queries';
import { mangaChaptersQueryOptions, useFetchMangaAndChapters } from '../manga/manga-queries';
import { useMigrateManga } from './migration-queries';
import { formatChapterNumbers, planMigration } from './migration-utils';

interface MigrateDialogProps {
  from: MangaDetailFragment;
  to: SourceManga;
  onClose: () => void;
}

/** Shows what moving to another source would do, and does it. */
export function MigrateDialog({ from, to, onClose }: MigrateDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const oldChapters = useQuery(mangaChaptersQueryOptions(from.id));
  const { mutate: fetchTarget, ...target } = useFetchMangaAndChapters(to.id);
  const migration = useMigrateManga();
  const [removeOld, setRemoveOld] = useState(true);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  // The search result has no chapters: they have to be read from the source.
  const fetched = useRef(false);
  useEffect(() => {
    if (fetched.current) return;
    fetched.current = true;
    fetchTarget();
  }, [fetchTarget]);

  const found = target.data?.fetchMangaAndChapters;
  const plan = useMemo(
    () => (found && oldChapters.data ? planMigration(oldChapters.data, found.chapters) : null),
    [found, oldChapters.data],
  );
  const error = target.error ?? oldChapters.error;
  const readBefore = oldChapters.data?.filter((chapter) => chapter.isRead).length ?? 0;
  const categories = from.categories.nodes.map((category) => category.name);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onCancel={(event) => {
        if (migration.isPending) event.preventDefault();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current && !migration.isPending) onClose(); // backdrop click
      }}
      aria-labelledby="migrate-dialog-title"
      className="m-0 mt-auto w-full max-w-none rounded-t-2xl rounded-b-none border border-x-0 border-b-0 border-neutral-800 bg-neutral-950 p-0 pb-[env(safe-area-inset-bottom)] text-neutral-100 backdrop:bg-black/70 sm:m-auto sm:w-[min(30rem,calc(100vw-2rem))] sm:rounded-xl sm:border sm:pb-0"
    >
      <div className="space-y-4 p-5">
        <div>
          <h2 id="migrate-dialog-title" className="text-lg font-semibold">
            Cambiar de fuente
          </h2>
          <p className="text-sm text-neutral-400">
            {from.title} ({from.source?.displayName ?? 'fuente desinstalada'}) → {to.title}
            {found?.manga.source && ` (${found.manga.source.displayName})`}
          </p>
        </div>

        {error ? (
          <div className="space-y-2 text-sm text-neutral-300">
            <p>No se pudieron obtener los capítulos: {error.message}</p>
            <button
              type="button"
              onClick={() => {
                if (oldChapters.isError) void oldChapters.refetch();
                if (target.isError) fetchTarget();
              }}
              className="rounded-md bg-neutral-800 px-3 py-1.5 text-neutral-100 hover:bg-neutral-700"
            >
              Reintentar
            </button>
          </div>
        ) : !plan || !found ? (
          <p className="text-sm text-neutral-500">Comparando los capítulos…</p>
        ) : (
          <>
            <ul className="list-disc space-y-1 pl-5 text-sm text-neutral-300">
              <li>
                {found.chapters.length} capítulos en la nueva fuente ({oldChapters.data?.length ?? 0} en la actual).
              </li>
              <li>
                {readBefore === 0
                  ? 'No tenías capítulos leídos.'
                  : `Se marcarán ${plan.read.length} como leídos (tenías ${readBefore}).`}
              </li>
              {plan.missing.length > 0 && (
                <li className="text-amber-400">
                  Leídos que no están en la nueva fuente: {formatChapterNumbers(plan.missing)}.
                </li>
              )}
              {categories.length > 0 && <li>Categorías: {categories.join(', ')}.</li>}
              {from.trackRecords.nodes.length > 0 && <li>Se mantiene el seguimiento en tus listas.</li>}
              {from.downloadCount > 0 && (
                <li>Los {from.downloadCount} capítulos descargados en el servidor no se copian.</li>
              )}
            </ul>
            <label className="flex cursor-pointer items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={removeOld}
                onChange={(event) => setRemoveOld(event.target.checked)}
                className="size-4 accent-neutral-200"
              />
              Quitar el actual de la biblioteca
            </label>
          </>
        )}

        {migration.isError && (
          <p role="alert" className="text-sm text-red-400">
            No se pudo terminar: {migration.error.message}. Puedes volver a intentarlo sin perder nada.
          </p>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={migration.isPending}
            className="rounded-md px-4 py-2 text-sm text-neutral-300 hover:bg-neutral-900 hover:text-white disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!plan || !found || found.chapters.length === 0 || migration.isPending}
            onClick={() => {
              if (!plan || !found) return;
              migration.mutate(
                { from, to: found.manga, plan, removeOld },
                { onSuccess: () => void navigate(`/manga/${to.id}`, { replace: true }) },
              );
            }}
            className="rounded-md bg-neutral-100 px-4 py-2 text-sm font-medium text-black hover:bg-white disabled:opacity-50"
          >
            {migration.isPending ? 'Cambiando…' : 'Cambiar'}
          </button>
        </div>
      </div>
    </dialog>
  );
}

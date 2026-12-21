import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { categoriesQueryOptions, useCreateCategory } from '../library/library-queries';
import { DEFAULT_CATEGORY_ID, hasCategoryName } from '../library/library-utils';

interface CategoryDialogProps {
  open: boolean;
  /** Categories the manga is in now. */
  current: readonly number[];
  saving: boolean;
  onSave: (change: { add: number[]; remove: number[] }) => void;
  onClose: () => void;
}

/**
 * Category picker on a native <dialog> (focus trap, Esc and backdrop for free). No
 * category selected = the default category.
 */
export function CategoryDialog({ open, current, saving, onSave, onClose }: CategoryDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const categories = useQuery({ ...categoriesQueryOptions(), enabled: open });
  const create = useCreateCategory();
  const [selected, setSelected] = useState<ReadonlySet<number>>(() => new Set(current));
  const [newName, setNewName] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const allCategories = categories.data ?? [];
  const choices = allCategories
    .filter((category) => category.id !== DEFAULT_CATEGORY_ID)
    .sort((a, b) => a.order - b.order);

  const trimmedNew = newName.trim();
  const duplicateNew = hasCategoryName(allCategories, trimmedNew);
  const canCreate = trimmedNew !== '' && !duplicateNew && !create.isPending;

  const toggle = (id: number) =>
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const save = () => {
    const before = new Set(current);
    onSave({
      add: [...selected].filter((id) => !before.has(id)),
      remove: [...before].filter((id) => !selected.has(id)),
    });
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose(); // backdrop click
      }}
      aria-labelledby="category-dialog-title"
      className="m-0 mt-auto w-full max-w-none rounded-t-2xl rounded-b-none border border-x-0 border-b-0 border-neutral-800 bg-neutral-950 p-0 pb-[env(safe-area-inset-bottom)] text-neutral-100 backdrop:bg-black/70 sm:m-auto sm:w-[min(24rem,calc(100vw-2rem))] sm:rounded-xl sm:border sm:pb-0"
    >
      <div className="space-y-4 p-5">
        <h2 id="category-dialog-title" className="text-lg font-semibold">
          Categorías
        </h2>
        {categories.isPending ? (
          <p className="text-sm text-neutral-500">Cargando…</p>
        ) : choices.length === 0 ? (
          <p className="text-sm text-neutral-400">
            Sin categorías todavía. Crea una abajo o guarda para dejarlo en «Default».
          </p>
        ) : (
          <ul className="max-h-72 space-y-1 overflow-y-auto">
            {choices.map((category) => (
              <li key={category.id}>
                <label className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-neutral-900">
                  <input
                    type="checkbox"
                    checked={selected.has(category.id)}
                    onChange={() => toggle(category.id)}
                    className="size-4 accent-neutral-200"
                  />
                  <span className="text-sm">{category.name}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!canCreate) return;
            create.mutate(trimmedNew, {
              onSuccess: (created) => {
                setNewName('');
                if (created) {
                  setSelected((previous) => new Set(previous).add(created.id));
                }
              },
            });
          }}
          className="space-y-1.5"
        >
          <div className="flex gap-2">
            <input
              type="text"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder="Nueva categoría"
              aria-label="Nueva categoría"
              className="min-w-0 flex-1 rounded-md border border-neutral-800 bg-neutral-950 px-3 py-1.5 text-sm placeholder:text-neutral-600 focus:border-neutral-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!canCreate}
              className="shrink-0 rounded-md border border-neutral-700 px-3 py-1.5 text-sm text-neutral-200 hover:bg-neutral-900 disabled:opacity-50"
            >
              {create.isPending ? 'Creando…' : 'Crear'}
            </button>
          </div>
          {duplicateNew && <p className="text-xs text-red-400">Ya existe una categoría con ese nombre.</p>}
          {create.isError && (
            <p role="alert" className="text-xs text-red-400">
              No se pudo crear la categoría: {create.error.message}
            </p>
          )}
        </form>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-4 py-2 text-sm text-neutral-300 hover:bg-neutral-900 hover:text-white"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving || categories.isPending}
            className="rounded-md bg-neutral-100 px-4 py-2 text-sm font-medium text-black hover:bg-white disabled:opacity-50"
          >
            {saving ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </div>
    </dialog>
  );
}

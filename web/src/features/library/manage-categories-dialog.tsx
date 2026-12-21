import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import {
  categoriesQueryOptions,
  useCreateCategory,
  useDeleteCategory,
  useReorderCategory,
  useRenameCategory,
} from './library-queries';
import { DEFAULT_CATEGORY_ID, type LibraryCategory, hasCategoryName } from './library-utils';

interface ManageCategoriesDialogProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Create, rename, reorder and delete library categories on a native <dialog>.
 * The default category (id 0) is managed automatically by Suwayomi and cannot be edited.
 */
export function ManageCategoriesDialog({ open, onClose }: ManageCategoriesDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const categories = useQuery({ ...categoriesQueryOptions(), enabled: open });
  const create = useCreateCategory();
  const reorder = useReorderCategory();
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const allCategories = categories.data ?? [];
  const ordered = [...allCategories]
    .filter((category) => category.id !== DEFAULT_CATEGORY_ID)
    .sort((a, b) => a.order - b.order);

  const trimmedNew = newName.trim();
  const duplicateNew = hasCategoryName(allCategories, trimmedNew);
  const canCreate = trimmedNew !== '' && !duplicateNew && !create.isPending;

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onCancel={(event) => {
        if (editingId !== null) {
          event.preventDefault();
          setEditingId(null);
        }
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose(); // backdrop click
      }}
      aria-labelledby="manage-categories-title"
      className="m-0 mt-auto w-full max-w-none rounded-t-2xl rounded-b-none border border-x-0 border-b-0 border-neutral-800 bg-neutral-950 p-0 pb-[env(safe-area-inset-bottom)] text-neutral-100 backdrop:bg-black/70 sm:m-auto sm:w-[min(28rem,calc(100vw-2rem))] sm:rounded-xl sm:border sm:pb-0"
    >
      <div className="space-y-4 p-5">
        <h2 id="manage-categories-title" className="text-lg font-semibold">
          Gestionar categorías
        </h2>

        {categories.isPending ? (
          <p className="text-sm text-neutral-500">Cargando…</p>
        ) : categories.isError ? (
          <p role="alert" className="text-sm text-red-400">
            No se pudieron cargar las categorías: {categories.error.message}
          </p>
        ) : ordered.length === 0 ? (
          <p className="text-sm text-neutral-400">
            Sin categorías propias. Los mangas sin categoría aparecen en «Default».
          </p>
        ) : (
          <div className="space-y-2">
            <ul className="max-h-72 divide-y divide-neutral-900 overflow-y-auto rounded-lg border border-neutral-900">
              {ordered.map((category, index) => (
                <CategoryRow
                  key={category.id}
                  category={category}
                  allCategories={allCategories}
                  isFirst={index === 0}
                  isLast={index === ordered.length - 1}
                  reordering={reorder.isPending}
                  editing={editingId === category.id}
                  onStartEdit={() => {
                    setRowError(null);
                    setEditingId(category.id);
                  }}
                  onEndEdit={() => setEditingId(null)}
                  onError={setRowError}
                  onMove={(delta) => {
                    const neighbor = ordered[index + delta];
                    if (!neighbor) return;
                    setRowError(null);
                    reorder.mutate(
                      { id: category.id, position: neighbor.order },
                      { onError: (error) => setRowError(error.message) },
                    );
                  }}
                />
              ))}
            </ul>
            <p className="text-xs text-neutral-500">
              Borrar una categoría no elimina los mangas de tu biblioteca; los que queden sin categoría pasan a «Default».
            </p>
          </div>
        )}

        {rowError && (
          <p role="alert" className="text-sm text-red-400">
            {rowError}
          </p>
        )}

        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!canCreate) return;
            setRowError(null);
            create.mutate(trimmedNew, { onSuccess: () => setNewName('') });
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
              className="min-w-0 flex-1 rounded-md border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm placeholder:text-neutral-600 focus:border-neutral-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!canCreate}
              className="shrink-0 rounded-md bg-neutral-100 px-4 py-2 text-sm font-medium text-black hover:bg-white disabled:opacity-50"
            >
              {create.isPending ? 'Creando…' : 'Crear'}
            </button>
          </div>
          {duplicateNew && (
            <p className="text-xs text-red-400">Ya existe una categoría con ese nombre.</p>
          )}
          {create.isError && (
            <p role="alert" className="text-xs text-red-400">
              No se pudo crear la categoría: {create.error.message}
            </p>
          )}
        </form>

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

interface CategoryRowProps {
  category: LibraryCategory;
  allCategories: readonly LibraryCategory[];
  isFirst: boolean;
  isLast: boolean;
  reordering: boolean;
  editing: boolean;
  onStartEdit: () => void;
  onEndEdit: () => void;
  onError: (message: string | null) => void;
  onMove: (delta: -1 | 1) => void;
}

function CategoryRow({
  category,
  allCategories,
  isFirst,
  isLast,
  reordering,
  editing,
  onStartEdit,
  onEndEdit,
  onError,
  onMove,
}: CategoryRowProps) {
  const rename = useRenameCategory();
  const remove = useDeleteCategory();
  const [draft, setDraft] = useState(category.name);
  const [confirming, setConfirming] = useState(false);

  const startEdit = () => {
    setDraft(category.name);
    setConfirming(false);
    onStartEdit();
  };

  if (editing) {
    const trimmed = draft.trim();
    const duplicate = hasCategoryName(allCategories, trimmed, category.id);
    const unchanged = trimmed === category.name;
    const canSave = trimmed !== '' && !duplicate && !rename.isPending;

    return (
      <li className="space-y-1.5 px-3 py-2.5">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!canSave) return;
            if (unchanged) {
              onEndEdit();
              return;
            }
            onError(null);
            rename.mutate(
              { id: category.id, name: trimmed },
              {
                onSuccess: () => onEndEdit(),
                onError: (error) => onError(error.message),
              },
            );
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            autoFocus
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                onEndEdit();
              }
            }}
            aria-label={`Renombrar ${category.name}`}
            className="min-w-0 flex-1 rounded-md border border-neutral-700 bg-neutral-950 px-2.5 py-1.5 text-sm focus:border-neutral-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!canSave}
            className="shrink-0 rounded-md bg-neutral-100 px-3 py-1.5 text-sm font-medium text-black hover:bg-white disabled:opacity-50"
          >
            {rename.isPending ? 'Guardando…' : 'Guardar'}
          </button>
          <button
            type="button"
            onClick={onEndEdit}
            className="shrink-0 rounded-md border border-neutral-800 px-3 py-1.5 text-sm text-neutral-300 hover:text-white"
          >
            Cancelar
          </button>
        </form>
        {duplicate && <p className="text-xs text-red-400">Ya existe una categoría con ese nombre.</p>}
      </li>
    );
  }

  return (
    <li className="flex items-center gap-2 px-2 py-2">
      <div className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          onClick={() => onMove(-1)}
          disabled={isFirst || reordering}
          aria-label={`Subir ${category.name}`}
          title="Subir"
          className="rounded px-1.5 py-1 text-xs text-neutral-400 hover:bg-neutral-900 hover:text-white disabled:opacity-30"
        >
          ↑
        </button>
        <button
          type="button"
          onClick={() => onMove(1)}
          disabled={isLast || reordering}
          aria-label={`Bajar ${category.name}`}
          title="Bajar"
          className="rounded px-1.5 py-1 text-xs text-neutral-400 hover:bg-neutral-900 hover:text-white disabled:opacity-30"
        >
          ↓
        </button>
      </div>
      <div className="min-w-0 flex-1">
        <span className="truncate text-sm text-neutral-100">{category.name}</span>
        <span className="ml-2 text-xs text-neutral-500 tabular-nums">{category.mangas.totalCount}</span>
      </div>
      {confirming ? (
        <div className="flex shrink-0 items-center gap-1.5 text-sm">
          <span className="text-neutral-400">¿Borrar?</span>
          <button
            type="button"
            disabled={remove.isPending}
            onClick={() => {
              onError(null);
              remove.mutate(category.id, {
                onError: (error) => onError(error.message),
                onSettled: () => setConfirming(false),
              });
            }}
            className="rounded-md bg-red-900/60 px-2.5 py-1 text-red-100 hover:bg-red-800 disabled:opacity-50"
          >
            Sí
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="rounded-md border border-neutral-800 px-2.5 py-1 text-neutral-300 hover:text-white"
          >
            No
          </button>
        </div>
      ) : (
        <div className="flex shrink-0 items-center gap-1 text-sm">
          <button
            type="button"
            onClick={startEdit}
            aria-label={`Renombrar ${category.name}`}
            className="rounded-md px-2 py-1 text-neutral-300 hover:bg-neutral-900 hover:text-white"
          >
            Renombrar
          </button>
          <button
            type="button"
            onClick={() => setConfirming(true)}
            aria-label={`Borrar ${category.name}`}
            className="rounded-md px-2 py-1 text-neutral-400 hover:bg-neutral-900 hover:text-red-300"
          >
            Borrar
          </button>
        </div>
      )}
    </li>
  );
}

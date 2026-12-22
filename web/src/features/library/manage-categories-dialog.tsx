import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ConfirmButton } from '../../components/controls';
import { Dialog } from '../../components/dialog';
import { ErrorText, LoadingText } from '../../components/feedback';
import { Icon, type IconName } from '../../components/icon';
import { buttonClass, iconButtonClass } from '../../components/styles';
import {
  categoriesQueryOptions,
  useDeleteCategory,
  useReorderCategory,
  useRenameCategory,
} from './library-queries';
import { NewCategoryForm } from './new-category-form';
import { DEFAULT_CATEGORY_ID, type LibraryCategory, hasCategoryName } from './library-utils';

/**
 * Create, rename, reorder and delete library categories.
 * The default category (id 0) is managed automatically by Suwayomi and cannot be edited.
 */
export function ManageCategoriesDialog({ onClose }: { onClose: () => void }) {
  const categories = useQuery(categoriesQueryOptions());
  const reorder = useReorderCategory();
  const [editingId, setEditingId] = useState<number | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);

  const allCategories = categories.data ?? [];
  const ordered = [...allCategories]
    .filter((category) => category.id !== DEFAULT_CATEGORY_ID)
    .sort((a, b) => a.order - b.order);

  return (
    <Dialog
      title="Gestionar categorías"
      onClose={onClose}
      onEscape={() => {
        if (editingId === null) return false;
        setEditingId(null);
        return true;
      }}
      footer={<NewCategoryForm categories={allCategories} />}
    >
      {categories.isPending ? (
        <LoadingText>Cargando…</LoadingText>
      ) : categories.isError ? (
        <ErrorText>No se pudieron cargar las categorías: {categories.error.message}</ErrorText>
      ) : ordered.length === 0 ? (
        <p className="text-sm text-muted">Sin categorías propias. Los mangas sin categoría aparecen en «Default».</p>
      ) : (
        <>
          <ul className="-mx-2 divide-y divide-line">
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
          <p className="mt-3 text-[0.8125rem] text-muted">
            Borrar una categoría no elimina los mangas de tu biblioteca; los que queden sin categoría pasan a «Default».
          </p>
        </>
      )}
      {rowError && <ErrorText>{rowError}</ErrorText>}
    </Dialog>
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

  const startEdit = () => {
    setDraft(category.name);
    onStartEdit();
  };

  if (editing) {
    const trimmed = draft.trim();
    const duplicate = hasCategoryName(allCategories, trimmed, category.id);
    const unchanged = trimmed === category.name;
    const canSave = trimmed !== '' && !duplicate && !rename.isPending;

    return (
      <li className="space-y-1.5 px-2 py-2.5">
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
          className="flex items-center gap-2"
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
            className="field w-auto flex-1"
          />
          <button
            type="submit"
            disabled={!canSave}
            className={buttonClass('primary', 'sm')}
          >
            {rename.isPending ? 'Guardando…' : 'Guardar'}
          </button>
          <button
            type="button"
            onClick={onEndEdit}
            className={buttonClass('ghost', 'sm')}
          >
            Cancelar
          </button>
        </form>
        {duplicate && <ErrorText>Ya existe una categoría con ese nombre.</ErrorText>}
      </li>
    );
  }

  return (
    <li className="flex min-h-14 items-center gap-1 px-2 py-1.5">
      <p className="mr-auto min-w-0 truncate text-[0.9375rem] font-semibold">
        {category.name}
        <span className="ml-2 text-xs font-medium text-faint tabular-nums">{category.mangas.totalCount}</span>
      </p>
      <RowButton label={`Subir ${category.name}`} icon="arrowUp" disabled={isFirst || reordering} onClick={() => onMove(-1)} />
      <RowButton label={`Bajar ${category.name}`} icon="arrowDown" disabled={isLast || reordering} onClick={() => onMove(1)} />
      <RowButton label={`Renombrar ${category.name}`} icon="pencil" onClick={startEdit} />
      <ConfirmButton
        question="¿Borrar?"
        busy={remove.isPending}
        ariaLabel={`Borrar ${category.name}`}
        className={iconButtonClass('ghost', 'size-9 hover:text-danger')}
        onConfirm={() => {
          onError(null);
          remove.mutate(category.id, { onError: (error) => onError(error.message) });
        }}
      >
        <Icon name="trash" className="size-4.5" />
      </ConfirmButton>
    </li>
  );
}

function RowButton({
  label,
  icon,
  disabled = false,
  onClick,
}: {
  label: string;
  icon: IconName;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={iconButtonClass('ghost', 'size-9')}
    >
      <Icon name={icon} className="size-4.5" />
    </button>
  );
}

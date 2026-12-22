import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Dialog } from '../../components/dialog';
import { LoadingText } from '../../components/feedback';
import { buttonClass } from '../../components/styles';
import { categoriesQueryOptions } from '../library/library-queries';
import { DEFAULT_CATEGORY_ID } from '../library/library-utils';
import { NewCategoryForm } from '../library/new-category-form';

interface CategoryDialogProps {
  /** Categories the manga is in now. */
  current: readonly number[];
  saving: boolean;
  onSave: (change: { add: number[]; remove: number[] }) => void;
  onClose: () => void;
}

/** Category picker. No category selected = the default category. */
export function CategoryDialog({ current, saving, onSave, onClose }: CategoryDialogProps) {
  const categories = useQuery(categoriesQueryOptions());
  const [selected, setSelected] = useState<ReadonlySet<number>>(() => new Set(current));

  const allCategories = categories.data ?? [];
  const choices = allCategories
    .filter((category) => category.id !== DEFAULT_CATEGORY_ID)
    .sort((a, b) => a.order - b.order);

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
    <Dialog
      title="Categorías"
      width="25rem"
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className={buttonClass('ghost')}>
            Cancelar
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving || categories.isPending}
            className={buttonClass('primary')}
          >
            {saving ? 'Guardando…' : 'Guardar'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {categories.isPending ? (
          <LoadingText>Cargando…</LoadingText>
        ) : choices.length === 0 ? (
          <p className="text-sm text-muted">Sin categorías todavía. Crea una abajo o guarda para dejarlo en «Default».</p>
        ) : (
          <ul className="-mx-2">
            {choices.map((category) => (
              <li key={category.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 transition-colors hover:bg-raised">
                  <input
                    type="checkbox"
                    checked={selected.has(category.id)}
                    onChange={() => toggle(category.id)}
                    className="checkbox"
                  />
                  <span className="text-[0.9375rem] font-medium">{category.name}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <NewCategoryForm
          categories={allCategories}
          onCreated={(id) => setSelected((previous) => new Set(previous).add(id))}
        />
      </div>
    </Dialog>
  );
}

import { useState } from 'react';
import { ErrorText } from '../../components/feedback';
import { buttonClass } from '../../components/styles';
import { useCreateCategory } from './library-queries';
import { type LibraryCategory, hasCategoryName } from './library-utils';

export function NewCategoryForm({
  categories,
  onCreated,
}: {
  /** Existing ones: names cannot be repeated. */
  categories: readonly LibraryCategory[];
  onCreated?: (id: number) => void;
}) {
  const create = useCreateCategory();
  const [name, setName] = useState('');
  const trimmed = name.trim();
  const duplicate = hasCategoryName(categories, trimmed);
  const canCreate = trimmed !== '' && !duplicate && !create.isPending;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!canCreate) return;
        create.mutate(trimmed, {
          onSuccess: (created) => {
            setName('');
            if (created) onCreated?.(created.id);
          },
        });
      }}
      className="w-full space-y-1.5"
    >
      <div className="flex gap-2">
        <input
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Nueva categoría"
          aria-label="Nueva categoría"
          className="field w-auto flex-1"
        />
        <button type="submit" disabled={!canCreate} className={buttonClass()}>
          {create.isPending ? 'Creando…' : 'Crear'}
        </button>
      </div>
      {duplicate && <ErrorText>Ya existe una categoría con ese nombre.</ErrorText>}
      {create.isError && <ErrorText>No se pudo crear la categoría: {create.error.message}</ErrorText>}
    </form>
  );
}

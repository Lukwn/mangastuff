import { useQuery } from '@tanstack/react-query';
import { CategoriesDocument } from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { queryKeys } from '../../lib/query-keys';

// Scaffold: proves the GraphQL path end to end (Vite proxy -> Suwayomi -> typed result).
export function LibraryPage() {
  const categories = useQuery({
    queryKey: queryKeys.categories,
    queryFn: ({ signal }) => execute(CategoriesDocument, undefined, { signal }),
  });

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Biblioteca</h1>

      {categories.isPending && <p className="text-sm text-neutral-500">Cargando…</p>}
      {categories.isError && (
        <p className="text-sm text-red-400">No se pudieron cargar las categorías: {categories.error.message}</p>
      )}
      {categories.isSuccess && (
        <ul className="divide-y divide-neutral-800 rounded-lg border border-neutral-800">
          {categories.data.categories.nodes.map((category) => (
            <li key={category.id} className="flex items-center justify-between px-4 py-3 text-sm">
              <span>{category.name}</span>
              <span className="text-neutral-500">{category.mangas.totalCount} mangas</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

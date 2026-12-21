import { queryOptions } from '@tanstack/react-query';
import { CategoriesDocument, LibraryMangasDocument } from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { queryKeys } from '../../lib/query-keys';

// Both read Suwayomi's database only: no remote scraping.

export const categoriesQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.categories,
    queryFn: async ({ signal }) => (await execute(CategoriesDocument, undefined, { signal })).categories.nodes,
  });

export const libraryMangasQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.libraryMangas,
    queryFn: async ({ signal }) => (await execute(LibraryMangasDocument, undefined, { signal })).mangas.nodes,
  });

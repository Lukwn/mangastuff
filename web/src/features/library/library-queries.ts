import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CategoriesDocument,
  CreateCategoryDocument,
  DeleteCategoryDocument,
  LibraryMangasDocument,
  LibraryUpdateStatusDocument,
  RenameCategoryDocument,
  ReorderCategoryDocument,
  StopLibraryUpdateDocument,
  UpdateLibraryDocument,
} from '../../graphql/generated/graphql';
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

export const libraryUpdateStatusQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.libraryUpdateStatus,
    queryFn: async ({ signal }) =>
      (await execute(LibraryUpdateStatusDocument, undefined, { signal })).libraryUpdateStatus.jobsInfo,
    refetchInterval: (query) => (query.state.data?.isRunning ? 2000 : false),
  });

export function useUpdateLibrary() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (categories?: number[]) => execute(UpdateLibraryDocument, { categories }),
    onSuccess: (data) => {
      const jobsInfo = data.updateLibrary?.updateStatus.jobsInfo;
      if (jobsInfo) {
        queryClient.setQueryData(queryKeys.libraryUpdateStatus, jobsInfo);
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.libraryUpdateStatus });
    },
  });
}

export function useStopLibraryUpdate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => execute(StopLibraryUpdateDocument),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.libraryUpdateStatus }),
  });
}

export function useCreateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) =>
      (await execute(CreateCategoryDocument, { name })).createCategory?.category ?? null,
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.categories }),
  });
}

export function useRenameCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: number; name: string }) => execute(RenameCategoryDocument, { id, name }),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.categories }),
        queryClient.invalidateQueries({ queryKey: queryKeys.libraryMangas }),
        queryClient.invalidateQueries({ queryKey: queryKeys.mangaRoot }),
      ]),
  });
}

export function useDeleteCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (categoryId: number) => execute(DeleteCategoryDocument, { categoryId }),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.categories }),
        queryClient.invalidateQueries({ queryKey: queryKeys.libraryMangas }),
        queryClient.invalidateQueries({ queryKey: queryKeys.mangaRoot }),
      ]),
  });
}

export function useReorderCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, position }: { id: number; position: number }) =>
      execute(ReorderCategoryDocument, { id, position }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.categories }),
  });
}

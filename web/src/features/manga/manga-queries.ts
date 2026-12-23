import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  type ChapterListItemFragment,
  FetchMangaAndChaptersDocument,
  MangaDocument,
  SetMangaInLibraryDocument,
  UpdateChaptersDocument,
  UpdateMangaCategoriesDocument,
} from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { queryKeys } from '../../lib/query-keys';
import { setInLibraryInCatalogs } from '../browse/browse-queries';
import { sendTrackProgress } from '../tracking/tracking-queries';
import { forgetPending } from '../reader/pending-progress';
import { mangaChaptersQueryOptions } from '../reader/reader-queries';

export { mangaChaptersQueryOptions };

/** Cached manga details (Suwayomi's DB only, no scraping). */
export function mangaQueryOptions(mangaId: number) {
  return queryOptions({
    queryKey: queryKeys.manga(mangaId),
    queryFn: async ({ signal }) => (await execute(MangaDocument, { id: mangaId }, { signal })).manga,
  });
}

const bySourceOrderDesc = (a: ChapterListItemFragment, b: ChapterListItemFragment) => b.sourceOrder - a.sourceOrder;

/**
 * Remote scrape of the manga and its chapter list (`fetchMangaAndChapters` mutation).
 * Writes the result straight into the cached queries and refreshes library counters.
 */
export function useFetchMangaAndChapters(mangaId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ['fetchMangaAndChapters', mangaId],
    mutationFn: () =>
      execute(FetchMangaAndChaptersDocument, { id: mangaId, fetchManga: true, fetchChapters: true }),
    onSuccess: ({ fetchMangaAndChapters }) => {
      if (!fetchMangaAndChapters) return;
      queryClient.setQueryData(queryKeys.manga(mangaId), fetchMangaAndChapters.manga);
      queryClient.setQueryData(
        queryKeys.mangaChapters(mangaId),
        [...fetchMangaAndChapters.chapters].sort(bySourceOrderDesc),
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.libraryMangas });
    },
  });
}

function useInvalidateMangaViews(mangaId: number) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.manga(mangaId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.libraryMangas }),
      queryClient.invalidateQueries({ queryKey: queryKeys.categories }),
    ]);
}

export function useSetInLibrary(mangaId: number) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateMangaViews(mangaId);
  return useMutation({
    mutationFn: (inLibrary: boolean) => execute(SetMangaInLibraryDocument, { id: mangaId, inLibrary }),
    // Cached catalog pages keep their "in library" badge right without re-scraping.
    onSuccess: (_data, inLibrary) => setInLibraryInCatalogs(queryClient, mangaId, inLibrary),
    onSettled: invalidate,
  });
}

export function useUpdateMangaCategories(mangaId: number) {
  const invalidate = useInvalidateMangaViews(mangaId);
  return useMutation({
    mutationFn: ({ add, remove }: { add: number[]; remove: number[] }) =>
      execute(UpdateMangaCategoriesDocument, {
        id: mangaId,
        patch: { addToCategories: add, removeFromCategories: remove },
      }),
    onSettled: invalidate,
  });
}

export type ChapterPatch = { isRead?: boolean; isBookmarked?: boolean; lastPageRead?: number };

/** Read / bookmark changes, applied optimistically to the cached chapter list. */
export function useUpdateChapters(mangaId: number) {
  const queryClient = useQueryClient();
  const chaptersKey = queryKeys.mangaChapters(mangaId);
  return useMutation({
    mutationFn: ({ ids, patch }: { ids: number[]; patch: ChapterPatch }) =>
      execute(UpdateChaptersDocument, { ids, patch }),
    onMutate: async ({ ids, patch }) => {
      await queryClient.cancelQueries({ queryKey: chaptersKey });
      const previous = queryClient.getQueryData<ChapterListItemFragment[]>(chaptersKey);
      const affected = new Set(ids);
      queryClient.setQueryData<ChapterListItemFragment[]>(chaptersKey, (chapters) =>
        chapters?.map((chapter) => (affected.has(chapter.id) ? { ...chapter, ...patch } : chapter)),
      );
      return { previous };
    },
    onSuccess: (_data, { ids, patch }) => {
      if (patch.isRead === false) forgetPending(ids);
      if (patch.isRead) void sendTrackProgress(mangaId);
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(chaptersKey, context.previous);
    },
    onSettled: (_data, _error, { ids, patch }) =>
      Promise.all([
        ...(patch.isBookmarked === undefined ? [] : [queryClient.invalidateQueries({ queryKey: queryKeys.bookmarks })]),
        queryClient.invalidateQueries({ queryKey: chaptersKey }),
        queryClient.invalidateQueries({ queryKey: queryKeys.manga(mangaId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.libraryMangas }),
        ...ids.map((id) => queryClient.invalidateQueries({ queryKey: queryKeys.chapter(id) })),
      ]),
  });
}

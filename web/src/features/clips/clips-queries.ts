import { type QueryClient, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { BookmarksDocument, type BookmarksQuery, UpdateChaptersDocument } from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { queryKeys } from '../../lib/query-keys';
import type { Bookmark } from './bookmark-utils';
import { type Clip, deleteClip, listClips, restoreClip } from './clips-api';

export function clipsQueryOptions() {
  return queryOptions({
    queryKey: queryKeys.clips,
    queryFn: ({ signal }) => listClips(signal),
    // Another device may have cut something.
    staleTime: 0,
  });
}

/** Puts a clipping into the cached list, newest first. Without a cached list, nothing to do. */
export function cacheClip(queryClient: QueryClient, clip: Clip): void {
  queryClient.setQueryData<Clip[]>(queryKeys.clips, (clips) =>
    clips && [...clips.filter((other) => other.id !== clip.id), clip].sort((a, b) => b.createdAt - a.createdAt),
  );
}

const uncacheClip = (queryClient: QueryClient, id: string) =>
  queryClient.setQueryData<Clip[]>(queryKeys.clips, (clips) => clips?.filter((clip) => clip.id !== id));

/** In one scope, so that an undo never overtakes its removal. */
const SCOPE = { id: 'clips' };

export function useRemoveClip() {
  const queryClient = useQueryClient();
  return useMutation({
    scope: SCOPE,
    mutationFn: (clip: Clip) => deleteClip(clip.id),
    onMutate: async (clip) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.clips });
      uncacheClip(queryClient, clip.id);
    },
    onError: (_error, clip) => cacheClip(queryClient, clip),
  });
}

export function useRestoreClip() {
  const queryClient = useQueryClient();
  return useMutation({
    scope: SCOPE,
    mutationFn: (clip: Clip) => restoreClip(clip.id),
    onMutate: async (clip) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.clips });
      cacheClip(queryClient, clip);
    },
    onSuccess: (restored) => cacheClip(queryClient, restored),
    onError: (_error, clip) => uncacheClip(queryClient, clip.id),
  });
}

export function bookmarksQueryOptions() {
  return queryOptions({
    queryKey: queryKeys.bookmarks,
    queryFn: async ({ signal }) => (await execute(BookmarksDocument, undefined, { signal })).chapters.nodes,
    staleTime: 0,
  });
}

/**
 * Removes or puts back a mark. The row stays in the cached list, so that it can be undone in
 * place; the list is not asked for again while it is on screen.
 */
export function useSetBookmark() {
  const queryClient = useQueryClient();
  const patch = (id: number, isBookmarked: boolean) =>
    queryClient.setQueryData<BookmarksQuery['chapters']['nodes']>(queryKeys.bookmarks, (chapters) =>
      chapters?.map((chapter) => (chapter.id === id ? { ...chapter, isBookmarked } : chapter)),
    );
  return useMutation({
    scope: { id: 'bookmarks' },
    mutationFn: ({ chapter, isBookmarked }: { chapter: Bookmark; isBookmarked: boolean }) =>
      execute(UpdateChaptersDocument, { ids: [chapter.id], patch: { isBookmarked } }),
    onMutate: async ({ chapter, isBookmarked }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.bookmarks });
      patch(chapter.id, isBookmarked);
    },
    onError: (_error, { chapter, isBookmarked }) => patch(chapter.id, !isBookmarked),
    onSettled: (_data, _error, { chapter }) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.mangaChapters(chapter.manga.id) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.chapter(chapter.id) }),
      ]),
  });
}

import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  type MangaDetailFragment,
  SetMangaMetasDocument,
} from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { queryKeys } from '../../lib/query-keys';
import { searchSeriesWithUnread } from '../library/update-exclusions';
import { BATCH_META } from './chapter-batch';

export function useSetBatch(mangaId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (size: number) => {
      if (size > 0) {
        // Suwayomi skips series with something unread or not started: they would never gather.
        await searchSeriesWithUnread(queryClient, { notStarted: true });
      }
      const metas = [{ key: BATCH_META, value: size > 0 ? String(size) : '' }];
      await execute(SetMangaMetasDocument, { items: [{ mangaIds: [mangaId], metas }] });
      return metas[0]!;
    },
    onSuccess: (meta) => {
      queryClient.setQueryData<MangaDetailFragment>(
        queryKeys.manga(mangaId),
        (manga) => manga && { ...manga, meta: [...manga.meta.filter((item) => item.key !== BATCH_META), meta] },
      );
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.manga(mangaId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.libraryMangas }),
      ]);
    },
  });
}

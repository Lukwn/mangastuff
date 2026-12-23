import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  type MangaDetailFragment,
  SetMangaMetasDocument,
  SetUserUpdateSettingsDocument,
  UserUpdateSettingsDocument,
} from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { queryKeys } from '../../lib/query-keys';
import { BATCH_META } from './chapter-batch';

export const updateSettingsQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.updateSettings,
    queryFn: async ({ signal }) => (await execute(UserUpdateSettingsDocument, undefined, { signal })).userSettings,
  });

export function useSetBatch(mangaId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (size: number) => {
      if (size > 0) {
        // Suwayomi skips series with something unread or not started: they would never gather.
        const current = await queryClient.fetchQuery({ ...updateSettingsQueryOptions(), staleTime: 0 });
        if (current.excludeUnreadChapters || current.excludeNotStarted) {
          const { setUserSettings } = await execute(SetUserUpdateSettingsDocument, {
            userSettings: { excludeUnreadChapters: false, excludeNotStarted: false },
          });
          queryClient.setQueryData(queryKeys.updateSettings, setUserSettings.userSettings);
        }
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

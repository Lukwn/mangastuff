import { type QueryClient, queryOptions } from '@tanstack/react-query';
import { SetUserUpdateSettingsDocument, UserUpdateSettingsDocument } from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { queryKeys } from '../../lib/query-keys';

export const updateSettingsQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.updateSettings,
    queryFn: async ({ signal }) => (await execute(UserUpdateSettingsDocument, undefined, { signal })).userSettings,
  });

/**
 * Makes the server look for new chapters also in series with something unread and, with
 * `notStarted`, in those not started. It only writes if something asked for is excluded.
 */
export async function searchSeriesWithUnread(queryClient: QueryClient, { notStarted = false } = {}) {
  const current = await queryClient.fetchQuery({ ...updateSettingsQueryOptions(), staleTime: 0 });
  if (!current.excludeUnreadChapters && !(notStarted && current.excludeNotStarted)) return;
  const { setUserSettings } = await execute(SetUserUpdateSettingsDocument, {
    userSettings: { excludeUnreadChapters: false, ...(notStarted && { excludeNotStarted: false }) },
  });
  queryClient.setQueryData(queryKeys.updateSettings, setUserSettings.userSettings);
}

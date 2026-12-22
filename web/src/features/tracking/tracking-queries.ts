import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  BindTrackDocument,
  FetchTrackDocument,
  LoginTrackerCredentialsDocument,
  LogoutTrackerDocument,
  SearchTrackerDocument,
  SetMangaMetasDocument,
  TrackProgressDocument,
  type TrackRecordItemFragment,
  TrackersDocument,
  UnbindTrackDocument,
  UpdateTrackDocument,
  type UpdateTrackMutationVariables,
} from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { queryKeys } from '../../lib/query-keys';
import { ANILIST_ID_META, encodeAniListId } from '../home/recommender';

/** Suwayomi's id for AniList: the same ids the recommendations use. */
export const ANILIST_TRACKER_ID = 2;

export const trackersQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.trackers,
    queryFn: async ({ signal }) => (await execute(TrackersDocument, undefined, { signal })).trackers.nodes,
    staleTime: 5 * 60_000,
  });

export const trackerSearchQueryOptions = (trackerId: number, query: string) =>
  queryOptions({
    queryKey: queryKeys.trackerSearch(trackerId, query),
    queryFn: async ({ signal }) =>
      (await execute(SearchTrackerDocument, { trackerId, query }, { signal })).searchTracker.trackSearches,
    enabled: query !== '',
    staleTime: 5 * 60_000,
    retry: false,
  });

/**
 * A record as it is now on the site. Always asked for before editing: Suwayomi sends the
 * whole record on every change, so an old copy would undo what was changed there.
 */
export const trackRecordQueryOptions = (recordId: number) =>
  queryOptions({
    queryKey: queryKeys.trackRecord(recordId),
    queryFn: async ({ signal }) =>
      (await execute(FetchTrackDocument, { recordId }, { signal })).fetchTrack.trackRecord ?? null,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });

/** Sends the highest chapter read to the sites this manga is followed on, if any. */
export async function sendTrackProgress(mangaId: number): Promise<void> {
  try {
    await execute(TrackProgressDocument, { mangaId });
  } catch (error) {
    // The next chapter read sends it again.
    console.warn('Failed to send the progress to the trackers', error);
  }
}

export function useBindTrack(mangaId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ trackerId, remoteId }: { trackerId: number; remoteId: string }) => {
      await execute(BindTrackDocument, { mangaId, trackerId, remoteId });
      if (trackerId === ANILIST_TRACKER_ID) {
        // Chosen by hand: better than the match by title the recommendations made.
        const item = { mangaIds: [mangaId], metas: [{ key: ANILIST_ID_META, value: encodeAniListId(Number(remoteId), 0) }] };
        await execute(SetMangaMetasDocument, { items: [item] }).catch((error: unknown) =>
          console.warn('Failed to store the AniList id', error),
        );
        void queryClient.invalidateQueries({ queryKey: queryKeys.aniListId(mangaId) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.libraryMangas });
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.manga(mangaId) }),
  });
}

export function useUpdateTrack(mangaId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (variables: UpdateTrackMutationVariables) =>
      (await execute(UpdateTrackDocument, variables)).updateTrack.trackRecord,
    onSuccess: (record, { recordId }) => {
      if (record) queryClient.setQueryData<TrackRecordItemFragment | null>(queryKeys.trackRecord(recordId), record);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.manga(mangaId) }),
  });
}

export function useUnbindTrack(mangaId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (variables: { recordId: number; deleteRemoteTrack: boolean }) =>
      execute(UnbindTrackDocument, variables),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.manga(mangaId) }),
  });
}

export function useConnectTracker() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (variables: { trackerId: number; username: string; password: string }) => {
      const { loginTrackerCredentials } = await execute(LoginTrackerCredentialsDocument, variables);
      if (!loginTrackerCredentials.isLoggedIn) throw new Error('El usuario o la contraseña no son correctos.');
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.trackers }),
  });
}

export function useDisconnectTracker() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (trackerId: number) => execute(LogoutTrackerDocument, { trackerId }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.trackers }),
  });
}

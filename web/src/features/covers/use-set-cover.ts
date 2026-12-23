import { type QueryClient, useMutation, useQueryClient } from '@tanstack/react-query';
import { create } from 'zustand';
import { NOTICE_MS } from '../../components/notice';
import { type MangaDetailFragment, SetMangaMetasDocument } from '../../graphql/generated/graphql';
import { useAuthStore } from '../../lib/auth';
import { execute } from '../../lib/graphql-client';
import { OWN_COVER_META, ownCover } from '../../lib/own-cover';
import { queryKeys } from '../../lib/query-keys';
import type { LibraryManga } from '../library/library-utils';
import { encodeImage } from '../reader/clipping/cut-image';
import { MAX_COVER_BYTES, uploadCover } from './covers-api';

type Meta = { key: string; value: string };

const withCover = <T extends { meta: Meta[] }>(manga: T, value: string): T => ({
  ...manga,
  meta: [...manga.meta.filter((item) => item.key !== OWN_COVER_META), { key: OWN_COVER_META, value }],
});

/** Makes a manga use an uploaded cover ('' = its own again), here and in what is cached. */
async function writeCover(queryClient: QueryClient, mangaId: number, value: string): Promise<void> {
  const metas = [{ key: OWN_COVER_META, value }];
  await execute(SetMangaMetasDocument, { items: [{ mangaIds: [mangaId], metas }] });
  const mangaKey = queryKeys.manga(mangaId);
  await Promise.all([
    queryClient.cancelQueries({ queryKey: mangaKey }),
    queryClient.cancelQueries({ queryKey: queryKeys.libraryMangas }),
  ]);
  queryClient.setQueryData<MangaDetailFragment>(mangaKey, (manga) => manga && withCover(manga, value));
  queryClient.setQueryData<LibraryManga[]>(queryKeys.libraryMangas, (mangas) =>
    mangas?.map((manga) => (manga.id === mangaId ? withCover(manga, value) : manga)),
  );
  for (const queryKey of [queryKeys.readingHistory, queryKeys.bookmarks, queryKeys.downloadStatus]) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

interface CoverNoticeState {
  /** What undoes the last change; null when there is nothing to say. */
  undo: (() => Promise<void>) | null;
  failed: boolean;
  revert: () => void;
  dismiss: () => void;
}

let noticeTimer: number | undefined;

/** Outside the picker, which is left right after saving. */
export const useCoverNotice = create<CoverNoticeState>()((set, get) => {
  const hideLater = () => {
    window.clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(() => get().dismiss(), NOTICE_MS);
  };
  return {
    undo: null,
    failed: false,
    revert: () => {
      const { undo } = get();
      get().dismiss();
      undo?.().catch((error: unknown) => {
        console.warn('Failed to undo a cover change', error);
        set({ failed: true });
        hideLater();
      });
    },
    dismiss: () => {
      window.clearTimeout(noticeTimer);
      set({ undo: null, failed: false });
    },
  };
});

function announce(undo: () => Promise<void>): void {
  useCoverNotice.setState({ undo, failed: false });
  window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => useCoverNotice.getState().dismiss(), NOTICE_MS);
}

// Another account must not be offered to undo what was done to this one.
useAuthStore.subscribe((state, previous) => {
  if (previous.userId !== null && state.userId !== previous.userId) useCoverNotice.getState().dismiss();
});

export interface CoverChange {
  /** Draws the new cover; null to go back to the original one. */
  draw: (() => Promise<HTMLCanvasElement>) | null;
  /** The id in use until now ('' = none), for undoing. */
  previous: string;
}

export async function setCover(queryClient: QueryClient, mangaId: number, { draw, previous }: CoverChange) {
  let value = '';
  if (draw) {
    const { image } = await encodeImage(await draw(), MAX_COVER_BYTES);
    value = (await uploadCover(image)).id;
    // Decoded before anything points at it, so that nothing flashes.
    const uploaded = new Image();
    uploaded.src = ownCover([{ key: OWN_COVER_META, value }]) ?? '';
    await uploaded.decode().catch(() => undefined);
  }
  await writeCover(queryClient, mangaId, value);
  announce(() => writeCover(queryClient, mangaId, previous));
}

export function useSetCover(mangaId: number) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: (change: CoverChange) => setCover(queryClient, mangaId, change) });
}

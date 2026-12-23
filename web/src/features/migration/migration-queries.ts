import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  BindTrackRecordDocument,
  FetchChapterPagesDocument,
  type MangaDetailFragment,
  SetMangaInLibraryDocument,
  SetMangaMetasDocument,
  UpdateChapterProgressDocument,
  UpdateChaptersDocument,
  UpdateMangaCategoriesDocument,
} from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { OWN_COVER_META, ownCoverId } from '../../lib/own-cover';
import { queryKeys } from '../../lib/query-keys';
import { setInLibraryInCatalogs } from '../browse/browse-queries';
import { storedAniListId } from '../home/home-utils';
import { ANILIST_ID_META, encodeAniListId } from '../home/recommender';
import { DEFAULT_CATEGORY_ID } from '../library/library-utils';
import { BATCH_META, batchSize } from '../manga/chapter-batch';
import { useReaderSettings } from '../reader/reader-settings';
import type { MigrationPlan } from './migration-utils';

interface Migration {
  from: MangaDetailFragment;
  to: MangaDetailFragment;
  plan: MigrationPlan;
  removeOld: boolean;
}

/**
 * Suwayomi cuts the page to the length of the chapter, unknown until its pages are asked
 * for: without this, a chapter left half read would start again.
 */
async function saveHalfRead(id: number, lastPageRead: number) {
  try {
    await execute(FetchChapterPagesDocument, { chapterId: id });
  } catch (error) {
    // The source does not give that chapter now: only its page is lost.
    console.warn('Failed to read the pages of a migrated chapter', error);
  }
  await execute(UpdateChapterProgressDocument, { id, lastPageRead });
}

/**
 * Every step can be repeated and the old manga is only touched at the end, so a failure
 * halfway loses nothing: trying again finishes the job.
 */
async function migrate({ from, to, plan, removeOld }: Migration) {
  if (plan.read.length > 0) await execute(UpdateChaptersDocument, { ids: plan.read, patch: { isRead: true } });
  if (plan.bookmarked.length > 0) {
    await execute(UpdateChaptersDocument, { ids: plan.bookmarked, patch: { isBookmarked: true } });
  }
  for (const chapter of plan.partial) await saveHalfRead(chapter.id, chapter.lastPageRead);
  if (plan.latest) {
    const { id, lastPageRead, isRead } = plan.latest;
    if (isRead) await execute(UpdateChapterProgressDocument, { id, lastPageRead, isRead });
    else await saveHalfRead(id, lastPageRead);
  }

  await execute(SetMangaInLibraryDocument, { id: to.id, inLibrary: true });
  const categories = from.categories.nodes.map((category) => category.id).filter((id) => id !== DEFAULT_CATEGORY_ID);
  if (categories.length > 0) {
    await execute(UpdateMangaCategoriesDocument, { id: to.id, patch: { addToCategories: categories } });
  }
  const followed = new Set(to.trackRecords.nodes.map((record) => record.trackerId));
  for (const record of from.trackRecords.nodes) {
    if (!followed.has(record.trackerId)) {
      await execute(BindTrackRecordDocument, { mangaId: to.id, trackRecordId: record.id });
    }
  }
  const metas: { key: string; value: string }[] = [];
  const aniListId = storedAniListId(from.meta);
  if (aniListId) metas.push({ key: ANILIST_ID_META, value: encodeAniListId(aniListId, 0) });
  // Uploaded covers are never deleted: both mangas can point at the same one.
  const cover = ownCoverId(from.meta);
  if (cover && !ownCoverId(to.meta)) metas.push({ key: OWN_COVER_META, value: cover });
  const batch = batchSize(from.meta);
  if (batch && !batchSize(to.meta)) metas.push({ key: BATCH_META, value: String(batch) });
  if (metas.length > 0) await execute(SetMangaMetasDocument, { items: [{ mangaIds: [to.id], metas }] });
  useReaderSettings.getState().copyManga(from.id, to.id);

  if (removeOld) await execute(SetMangaInLibraryDocument, { id: from.id, inLibrary: false });
}

export function useMigrateManga() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: migrate,
    onSuccess: (_data, { from, to, removeOld }) => {
      setInLibraryInCatalogs(queryClient, to.id, true);
      if (removeOld) setInLibraryInCatalogs(queryClient, from.id, false);
    },
    onSettled: (_data, _error, { from, to }) =>
      Promise.all(
        [
          queryKeys.manga(from.id),
          queryKeys.manga(to.id),
          queryKeys.mangaChapters(to.id),
          queryKeys.aniListId(to.id),
          queryKeys.libraryMangas,
          queryKeys.categories,
          queryKeys.readingHistory,
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ),
  });
}

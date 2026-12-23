import { queryOptions } from '@tanstack/react-query';
import {
  type ChapterListItemFragment,
  FetchChapterPagesDocument,
  MangaChaptersDocument,
  ReaderChapterDocument,
} from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { queryKeys } from '../../lib/query-keys';
import { nextChapter, previousChapter } from '../manga/chapter-copies';

export function chapterQueryOptions(chapterId: number) {
  return queryOptions({
    queryKey: queryKeys.chapter(chapterId),
    queryFn: async ({ signal }) =>
      (await execute(ReaderChapterDocument, { id: chapterId }, { signal })).chapter,
  });
}

export function mangaChaptersQueryOptions(mangaId: number) {
  return queryOptions({
    queryKey: queryKeys.mangaChapters(mangaId),
    queryFn: async ({ signal }) =>
      (await execute(MangaChaptersDocument, { mangaId }, { signal })).chapters.nodes,
  });
}

/**
 * Page image URLs of a chapter. Backed by the `fetchChapterPages` *mutation* (it makes
 * Suwayomi resolve the page list from the source), but idempotent, so it is modelled as
 * a cached query: fetched once per chapter, reused for prefetching the next chapter.
 */
export function chapterPagesQueryOptions(chapterId: number) {
  return queryOptions({
    queryKey: queryKeys.chapterPages(chapterId),
    queryFn: async ({ signal }) => {
      const { fetchChapterPages } = await execute(FetchChapterPagesDocument, { chapterId }, { signal });
      if (!fetchChapterPages) {
        throw new Error(`Suwayomi returned no pages for chapter ${chapterId}`);
      }
      return fetchChapterPages.pages;
    },
    staleTime: Infinity,
    gcTime: 10 * 60_000,
  });
}

export interface AdjacentChapters {
  previous: ChapterListItemFragment | undefined;
  next: ChapterListItemFragment | undefined;
}

/** Reading order is ascending `sourceOrder` (verified: chapter 1 has sourceOrder 1). */
export function findAdjacentChapters(
  chapters: readonly ChapterListItemFragment[],
  current: Pick<ChapterListItemFragment, 'sourceOrder' | 'chapterNumber' | 'scanlator'>,
): AdjacentChapters {
  return { previous: previousChapter(chapters, current), next: nextChapter(chapters, current) };
}

import { type QueryClient, keepPreviousData, queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import {
  type ChapterFilterInput,
  GlobalMetasDocument,
  IssueChaptersDocument,
  type IssueChaptersQuery,
  SetGlobalMetaDocument,
} from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { queryKeys } from '../../lib/query-keys';
import { libraryMangasQueryOptions } from '../library/library-queries';
import type { LibraryManga } from '../library/library-utils';
import { searchSeriesWithUnread } from '../library/update-exclusions';
import { applyPending, pendingEntry } from '../reader/pending-progress';
import {
  ISSUE_META,
  type Issue,
  type IssueRecord,
  type IssueSeries,
  composeIssue,
  isNewIssueDue,
  issueCandidates,
  openedIssue,
  parseIssueRecord,
  recordOf,
  seriesLeft,
} from './weekly-issue';

export type IssueChapterItem = IssueChaptersQuery['chapters']['nodes'][number];
export type LibraryIssue = Issue<LibraryManga, IssueChapterItem>;
export type LibraryIssueSeries = IssueSeries<LibraryManga, IssueChapterItem>;
export type IssueStatus = 'new' | 'reading' | 'done';

export const issueRecordQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.issueRecord,
    queryFn: async ({ client, signal }): Promise<IssueRecord | null> => {
      const { metas } = await execute(GlobalMetasDocument, { prefix: ISSUE_META }, { signal });
      const saved = parseIssueRecord(metas.nodes.find((meta) => meta.key === ISSUE_META)?.value);
      // One that could not be written is kept while the page lives.
      const held = client.getQueryData<IssueRecord | null>(queryKeys.issueRecord);
      return held && (!saved || held.openedAt > saved.openedAt) ? held : saved;
    },
  });

const issueChaptersQueryOptions = (filter: ChapterFilterInput) =>
  queryOptions({
    queryKey: [...queryKeys.issueChaptersRoot, filter],
    queryFn: async ({ signal }) => (await execute(IssueChaptersDocument, { filter }, { signal })).chapters.nodes,
  });

const openedFilter = (record: IssueRecord): ChapterFilterInput => ({
  id: { in: record.series.flatMap((series) => series.chapters) },
});

/**
 * A series skipped one week keeps something unread, and Suwayomi would stop looking for its
 * chapters: it would never gather for another issue. Done once per account and page.
 */
export function keepGathering(queryClient: QueryClient) {
  void queryClient
    .fetchQuery({
      queryKey: queryKeys.issueSearch,
      queryFn: async () => {
        await searchSeriesWithUnread(queryClient);
        return true;
      },
      // A failure leaves no data, so the next opening tries again.
      staleTime: Infinity,
      gcTime: Infinity,
      retry: false,
    })
    .catch((error: unknown) => console.warn('Failed to change the update settings', error));
}

/** Changes chapters in what is cached of the issue. */
export function patchIssueChapter(queryClient: QueryClient, chapterId: number, patch: Partial<IssueChapterItem>) {
  queryClient.setQueriesData<IssueChapterItem[]>({ queryKey: queryKeys.issueChaptersRoot }, (chapters) =>
    chapters?.map((chapter) => (chapter.id === chapterId ? { ...chapter, ...patch } : chapter)),
  );
}

/** What has been read and not sent yet counts as read. */
function withPending(chapters: readonly IssueChapterItem[]): IssueChapterItem[] {
  return chapters.map((chapter) => applyPending(chapter, pendingEntry(chapter.id)));
}

export interface IssueState {
  status: IssueStatus | null;
  issue: LibraryIssue | null;
  isPending: boolean;
  isError: boolean;
  /** Nothing it is made of is being fetched again. */
  settled: boolean;
  refetch: () => void;
}

/**
 * The current issue. With `opened`, only the one already written down: what is read inside it
 * must not turn into a newer one halfway.
 */
export function useIssue({ opened = false, enabled = true }: { opened?: boolean; enabled?: boolean } = {}): IssueState {
  const [now] = useState(() => new Date());
  const library = useQuery({ ...libraryMangasQueryOptions(), enabled });
  const record = useQuery({ ...issueRecordQueryOptions(), enabled });
  const previous = record.data ?? null;

  const candidates = useMemo(() => issueCandidates(library.data ?? []), [library.data]);
  const composing = !opened && enabled && record.data !== undefined && isNewIssueDue(previous, now) && candidates.length > 0;
  const fresh = useQuery({
    ...issueChaptersQueryOptions({
      mangaId: { in: candidates.map((manga) => manga.id) },
      isRead: { equalTo: false },
    }),
    enabled: composing && library.data !== undefined,
    placeholderData: keepPreviousData,
  });
  const composed = useMemo(
    () => (composing && library.data && fresh.data ? composeIssue(library.data, withPending(fresh.data), previous, now) : null),
    [composing, library.data, fresh.data, previous, now],
  );

  // Nothing older is shown until it is known that there is no new one.
  const composePending = composing && fresh.data === undefined && !fresh.isError;
  const reading = enabled && previous !== null && !composed && !composePending;
  const written = useQuery({
    ...issueChaptersQueryOptions(previous ? openedFilter(previous) : {}),
    enabled: reading,
    placeholderData: keepPreviousData,
  });
  const current = useMemo(
    () => (reading && previous && library.data && written.data ? openedIssue(previous, library.data, withPending(written.data)) : null),
    [reading, previous, library.data, written.data],
  );

  const issue = composed ?? current;
  const status = composed ? 'new' : current ? (seriesLeft(current).length > 0 ? 'reading' : 'done') : null;
  const failed = library.isError || record.isError || (composing && fresh.isError) || (reading && written.isError);
  const pending =
    !failed &&
    (library.data === undefined || record.data === undefined || composePending || (reading && written.data === undefined));

  return {
    status,
    issue,
    isPending: enabled && pending,
    isError: issue === null && failed,
    settled: !library.isFetching && !record.isFetching && !fresh.isFetching,
    refetch: () => {
      void library.refetch();
      void record.refetch();
      if (composing) void fresh.refetch();
      if (reading) void written.refetch();
    },
  };
}

/** Writes down an issue that has just been opened, for every device. */
export function useOpenIssue() {
  const queryClient = useQueryClient();
  return useCallback(
    async (issue: LibraryIssue) => {
      const previous = queryClient.getQueryData<IssueRecord | null>(queryKeys.issueRecord) ?? null;
      const record = recordOf(issue, previous, new Date());
      await queryClient.cancelQueries({ queryKey: queryKeys.issueRecord });
      // The chapters first: with the record alone there would be nothing to show for a moment.
      queryClient.setQueryData(
        issueChaptersQueryOptions(openedFilter(record)).queryKey,
        issue.series.flatMap((series) => series.chapters),
      );
      queryClient.setQueryData(queryKeys.issueRecord, record);
      try {
        await execute(SetGlobalMetaDocument, { key: ISSUE_META, value: JSON.stringify(record) });
      } catch (error) {
        console.warn('Failed to save the issue', error);
      }
    },
    [queryClient],
  );
}

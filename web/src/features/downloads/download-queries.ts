import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import {
  ClearDownloaderDocument,
  DeleteDownloadedChaptersDocument,
  DequeueChapterDownloadsDocument,
  type DownloadQueueItemFragment,
  DownloadSettingsDocument,
  type DownloadSettingsQuery,
  DownloadStatusDocument,
  type DownloadStatusQuery,
  EnqueueChapterDownloadsDocument,
  type PartialSettingsTypeInput,
  type SettingsDownloadConversionTypeInput,
  StartDownloaderDocument,
  StopDownloaderDocument,
  UpdateDownloadSettingsDocument,
} from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { queryKeys } from '../../lib/query-keys';

export type DownloadStatus = DownloadStatusQuery['downloadStatus'];
export type DownloadQueueItem = DownloadQueueItemFragment;
export type DownloadSettings = DownloadSettingsQuery['settings'];
export type DownloadConversion = DownloadSettings['downloadConversions'][number];

export const downloadStatusQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.downloadStatus,
    queryFn: async ({ signal }) => (await execute(DownloadStatusDocument, undefined, { signal })).downloadStatus,
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data || data.queue.length === 0) return false;
      return data.state === 'STARTED' ? 1500 : 5000;
    },
  });

/**
 * Watches the active queue and refreshes manga/chapter/library metadata whenever a
 * previously queued chapter finishes or leaves the queue. Never touches `chapterPages`.
 */
export function useDownloadStatusSync(status: DownloadStatus | undefined) {
  const queryClient = useQueryClient();
  const previousRef = useRef<Map<number, number>>(new Map());

  useEffect(() => {
    const next = new Map<number, number>();
    if (status) {
      for (const item of status.queue) {
        next.set(item.chapter.id, item.chapter.mangaId);
      }
    }

    const finishedMangaIds = new Set<number>();
    for (const [chapterId, mangaId] of previousRef.current) {
      if (!next.has(chapterId)) {
        finishedMangaIds.add(mangaId);
      }
    }
    previousRef.current = next;

    if (finishedMangaIds.size > 0) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.libraryMangas });
      for (const mangaId of finishedMangaIds) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.mangaChapters(mangaId) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.manga(mangaId) });
      }
    }
  }, [status, queryClient]);
}

export function useEnqueueDownloads() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: number[]) => execute(EnqueueChapterDownloadsDocument, { ids }),
    onSuccess: (data) => {
      const next = data.enqueueChapterDownloads?.downloadStatus;
      if (next) queryClient.setQueryData(queryKeys.downloadStatus, next);
    },
  });
}

export function useDequeueDownloads() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: number[]) => execute(DequeueChapterDownloadsDocument, { ids }),
    onSuccess: (data) => {
      const next = data.dequeueChapterDownloads?.downloadStatus;
      if (next) queryClient.setQueryData(queryKeys.downloadStatus, next);
    },
  });
}

export function useDeleteDownloadedChapters() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: number[]) => execute(DeleteDownloadedChaptersDocument, { ids }),
    onSuccess: (data) => {
      const mangaIds = new Set((data.deleteDownloadedChapters?.chapters ?? []).map((chapter) => chapter.mangaId));
      void queryClient.invalidateQueries({ queryKey: queryKeys.libraryMangas });
      for (const mangaId of mangaIds) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.mangaChapters(mangaId) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.manga(mangaId) });
      }
    },
  });
}

export function useStartDownloader() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => execute(StartDownloaderDocument),
    onSuccess: (data) => {
      const next = data.startDownloader?.downloadStatus;
      if (next) queryClient.setQueryData(queryKeys.downloadStatus, next);
    },
  });
}

export function useStopDownloader() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => execute(StopDownloaderDocument),
    onSuccess: (data) => {
      const next = data.stopDownloader?.downloadStatus;
      if (next) queryClient.setQueryData(queryKeys.downloadStatus, next);
    },
  });
}

export function useClearDownloader() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => execute(ClearDownloaderDocument),
    onSuccess: (data) => {
      const next = data.clearDownloader?.downloadStatus;
      if (next) queryClient.setQueryData(queryKeys.downloadStatus, next);
    },
  });
}

export const downloadSettingsQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.downloadSettings,
    queryFn: async ({ signal }) => (await execute(DownloadSettingsDocument, undefined, { signal })).settings,
    staleTime: 60_000,
  });

export function useUpdateDownloadSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: PartialSettingsTypeInput) => execute(UpdateDownloadSettingsDocument, { settings }),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.downloadSettings, data.setSettings.settings);
    },
  });
}

export function isWebpConversionEnabled(conversions: readonly DownloadConversion[]): boolean {
  return conversions.some((rule) => rule.target.toLowerCase() === 'image/webp');
}

export function webpQualityPercent(conversions: readonly DownloadConversion[]): number {
  const rule = conversions.find((item) => item.target.toLowerCase() === 'image/webp');
  const level = rule?.compressionLevel;
  if (typeof level !== 'number' || !Number.isFinite(level)) return 80;
  return Math.min(95, Math.max(60, Math.round(level * 100)));
}

/**
 * Builds Suwayomi `downloadConversions` rules for compressing JPEG/PNG pages to WebP
 * (leaving already-WebP and animated GIF untouched).
 */
export function buildWebpConversions(enabled: boolean, qualityPercent: number): SettingsDownloadConversionTypeInput[] {
  if (!enabled) return [];
  const compressionLevel = Math.min(0.95, Math.max(0.6, qualityPercent / 100));
  return [
    { mimeType: 'image/jpeg', target: 'image/webp', compressionLevel },
    { mimeType: 'image/png', target: 'image/webp', compressionLevel },
  ];
}

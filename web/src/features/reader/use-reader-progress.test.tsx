import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TrackProgressDocument,
  UpdateChapterProgressDocument,
  UpdateChaptersDocument,
} from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { useReaderProgress } from './use-reader-progress';

vi.mock('../../lib/graphql-client', () => ({ execute: vi.fn() }));

const executeMock = vi.mocked(execute);
/** Variables and options of every save so far. */
const saves = () =>
  executeMock.mock.calls
    .filter(([document]) => (document as unknown) === UpdateChapterProgressDocument)
    .map(([, variables, options]) => [variables, options]);
const sentToTrackers = () =>
  executeMock.mock.calls
    .filter(([document]) => (document as unknown) === TrackProgressDocument)
    .map(([, variables]) => variables);

const copiesMarked = () =>
  executeMock.mock.calls
    .filter(([document]) => (document as unknown) === UpdateChaptersDocument)
    .map(([, variables]) => variables);

interface RenderOptions {
  unreadCopies?: number[];
  initialPage?: number;
  initiallyRead?: boolean;
  /** Page a clipping opened, with the chapter read up to `initialPage`. */
  visit?: number;
}

function renderProgress(options: RenderOptions = {}) {
  const { initialPage = 0, initiallyRead = false, visit, unreadCopies } = options;
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook<void, { page: number; copies?: number[] | undefined }>(
    ({ page, copies }) =>
      useReaderProgress({
        unreadCopies: copies,
        mangaId: 1,
        chapterId: 10,
        pageCount: 20,
        currentPage: page,
        initialLastPageRead: initialPage,
        initiallyRead,
        visiting: visit !== undefined,
      }),
    { wrapper, initialProps: { page: visit ?? initialPage, copies: unreadCopies } },
  );
}

describe('useReaderProgress', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    executeMock.mockReset();
    executeMock.mockResolvedValue({} as never);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('saves nothing just for opening the chapter', () => {
    const { unmount } = renderProgress({ initialPage: 4 });
    vi.advanceTimersByTime(5000);
    unmount();
    expect(saves()).toEqual([]);
  });

  it('leaves the progress alone while visiting what had been read', () => {
    const { rerender, unmount } = renderProgress({ initialPage: 8, visit: 2 });
    rerender({ page: 3 });
    vi.advanceTimersByTime(5000);
    rerender({ page: 8 });
    unmount();
    expect(saves()).toEqual([]);
  });

  it('does not touch a chapter marked as read by hand until the visit moves on', () => {
    const { rerender } = renderProgress({ initiallyRead: true, visit: 4 });
    rerender({ page: 5 }); // the other half of the spread
    vi.advanceTimersByTime(5000);
    expect(saves()).toEqual([]);
    rerender({ page: 6 });
    vi.advanceTimersByTime(1500);
    expect(saves()).toEqual([[{ id: 10, lastPageRead: 6 }, { keepalive: false }]]);
  });

  it('saves again once a visit reads beyond it, and not the way back', () => {
    const { rerender, unmount } = renderProgress({ initialPage: 8, visit: 2 });
    rerender({ page: 10 });
    vi.advanceTimersByTime(1500);
    rerender({ page: 4 });
    unmount();
    expect(saves()).toEqual([[{ id: 10, lastPageRead: 10 }, { keepalive: false }]]);
  });

  it('saves once after the reader settles on a page', () => {
    const { rerender } = renderProgress();
    for (const page of [1, 2, 3]) {
      rerender({ page });
      vi.advanceTimersByTime(500);
    }
    expect(saves()).toEqual([]);
    vi.advanceTimersByTime(1500);
    expect(saves()).toEqual([[{ id: 10, lastPageRead: 3 }, { keepalive: false }]]);
  });

  it('flushes the pending page when leaving, with keepalive', () => {
    const { rerender, unmount } = renderProgress();
    rerender({ page: 5 });
    unmount();
    expect(saves()).toEqual([[{ id: 10, lastPageRead: 5 }, { keepalive: true }]]);
  });

  it('tells the trackers about a finished chapter, once it is saved', async () => {
    const { rerender } = renderProgress();
    rerender({ page: 5 });
    await vi.advanceTimersByTimeAsync(2000);
    expect(sentToTrackers()).toEqual([]);
    rerender({ page: 19 });
    expect(sentToTrackers()).toEqual([]);
    await vi.advanceTimersByTimeAsync(0);
    expect(sentToTrackers()).toEqual([{ mangaId: 1 }]);
  });

  it('marks the unread copies as read, once, when the chapter is finished', async () => {
    const { rerender } = renderProgress({ unreadCopies: [11, 12] });
    rerender({ page: 5, copies: [11, 12] });
    expect(copiesMarked()).toEqual([]);
    rerender({ page: 19, copies: [11, 12] });
    await vi.advanceTimersByTimeAsync(0);
    rerender({ page: 2, copies: [11] });
    rerender({ page: 19, copies: [11] });
    expect(copiesMarked()).toEqual([{ ids: [11, 12], patch: { isRead: true } }]);
  });

  it('marks the copies when the chapter list arrives after finishing', () => {
    const { rerender } = renderProgress();
    rerender({ page: 19 });
    expect(copiesMarked()).toEqual([]);
    rerender({ page: 19, copies: [11] });
    expect(copiesMarked()).toEqual([{ ids: [11], patch: { isRead: true } }]);
  });

  it('leaves the copies of a chapter that was already read', () => {
    const { rerender } = renderProgress({ initiallyRead: true, unreadCopies: [11] });
    rerender({ page: 19, copies: [11] });
    expect(copiesMarked()).toEqual([]);
  });

  it('marks the chapter as read at once on the last page and never un-reads it', async () => {
    const { rerender } = renderProgress();
    rerender({ page: 19 });
    expect(saves()).toEqual([[{ id: 10, lastPageRead: 19, isRead: true }, { keepalive: false }]]);
    await vi.advanceTimersByTimeAsync(0); // confirmed
    rerender({ page: 2 });
    vi.advanceTimersByTime(1500);
    expect(saves()[1]).toEqual([{ id: 10, lastPageRead: 2 }, { keepalive: false }]);
  });
});

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TrackProgressDocument, UpdateChapterProgressDocument } from '../../graphql/generated/graphql';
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

function renderProgress(options: { initialPage?: number; initiallyRead?: boolean } = {}) {
  const { initialPage = 0, initiallyRead = false } = options;
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(
    ({ page }) =>
      useReaderProgress({
        mangaId: 1,
        chapterId: 10,
        pageCount: 20,
        currentPage: page,
        initialLastPageRead: initialPage,
        initiallyRead,
      }),
    { wrapper, initialProps: { page: initialPage } },
  );
}

describe('useReaderProgress', () => {
  beforeEach(() => {
    vi.useFakeTimers();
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

  it('marks the chapter as read at once on the last page and never un-reads it', () => {
    const { rerender } = renderProgress();
    rerender({ page: 19 });
    expect(saves()).toEqual([[{ id: 10, lastPageRead: 19, isRead: true }, { keepalive: false }]]);
    rerender({ page: 2 });
    vi.advanceTimersByTime(1500);
    expect(saves()[1]).toEqual([{ id: 10, lastPageRead: 2 }, { keepalive: false }]);
  });
});

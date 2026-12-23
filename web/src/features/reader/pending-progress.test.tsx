import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PendingProgressChaptersDocument,
  TrackProgressDocument,
  UpdateChapterProgressDocument,
} from '../../graphql/generated/graphql';
import { useAuthStore } from '../../lib/auth';
import { execute } from '../../lib/graphql-client';
import { forgetPending, pendingEntry, saveProgress, syncPendingProgress } from './pending-progress';
import { ReaderPage } from './reader-page';

vi.mock('../../lib/graphql-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/graphql-client')>()),
  execute: vi.fn(),
}));
// Only what the page hands to the session matters here.
vi.mock('./reader-session', () => ({
  ReaderSession: ({ chapter }: { chapter: { lastPageRead: number } }) => <p>page {chapter.lastPageRead}</p>,
}));

const executeMock = vi.mocked(execute);
const client = new QueryClient();

interface ServerChapter {
  id: number;
  lastPageRead: number;
  isRead: boolean;
  lastReadAt: string;
}

/** A server that answers the sync query with `chapters`; `down` fails every save. */
function server(chapters: ServerChapter[] = [], down = false) {
  executeMock.mockReset();
  executeMock.mockImplementation((async (document: unknown) => {
    if (document === PendingProgressChaptersDocument) return { chapters: { nodes: chapters } };
    if (down) throw new TypeError('offline');
    return {};
  }) as never);
}
const sent = (wanted: unknown = UpdateChapterProgressDocument) =>
  executeMock.mock.calls
    .filter(([document]) => (document as unknown) === wanted)
    .map(([, variables]) => variables);

const chapter = (id: number, extra: Partial<ServerChapter> = {}) => ({
  id,
  lastPageRead: 0,
  isRead: false,
  lastReadAt: '0',
  ...extra,
});
const later = () => String(Math.floor(Date.now() / 1000) + 60);

async function failToSave(chapterId: number, lastPageRead: number, isRead = false) {
  server([], true);
  await saveProgress(client, { chapterId, mangaId: 1, lastPageRead, isRead }, false);
}

describe('pending progress', () => {
  beforeEach(() => {
    localStorage.clear();
    useAuthStore.setState({ userId: 1, authRequired: false });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    server();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('asks nothing without entries', async () => {
    await syncPendingProgress(client);
    expect(executeMock).not.toHaveBeenCalled();
  });

  it('forgets a save once confirmed', async () => {
    await saveProgress(client, { chapterId: 10, mangaId: 1, lastPageRead: 3, isRead: false }, false);
    expect(pendingEntry(10)).toBeUndefined();
  });

  it('keeps a failed save and sends it later, telling the trackers', async () => {
    await failToSave(10, 7, true);
    expect(pendingEntry(10)).toMatchObject({ lastPageRead: 7, isRead: true });
    server([chapter(10)]);
    await syncPendingProgress(client);
    expect(sent()).toEqual([{ id: 10, lastPageRead: 7, isRead: true }]);
    expect(sent(TrackProgressDocument)).toEqual([{ mangaId: 1 }]);
    expect(pendingEntry(10)).toBeUndefined();
  });

  it('keeps everything while the network is still down', async () => {
    await failToSave(10, 7);
    await failToSave(11, 2);
    server([chapter(10), chapter(11)], true);
    await syncPendingProgress(client);
    expect(sent()).toHaveLength(1);
    expect(pendingEntry(10)).toBeDefined();
    expect(pendingEntry(11)).toBeDefined();
  });

  it('does not drop a later save when an earlier one is confirmed', async () => {
    let confirm = () => {};
    executeMock.mockReturnValueOnce(new Promise((resolve) => (confirm = () => resolve({} as never))));
    const first = saveProgress(client, { chapterId: 10, mangaId: 1, lastPageRead: 1, isRead: true }, false);
    executeMock.mockRejectedValueOnce(new TypeError('offline'));
    await saveProgress(client, { chapterId: 10, mangaId: 1, lastPageRead: 2, isRead: false }, false);
    confirm();
    await first;
    expect(pendingEntry(10)).toMatchObject({ lastPageRead: 2, isRead: true });
  });

  it('gives way to newer progress on the server, but not to losing a finished chapter', async () => {
    await failToSave(10, 7, true);
    await failToSave(11, 7);
    await failToSave(12, 7, true);
    server([
      chapter(10, { lastPageRead: 2, lastReadAt: later() }),
      chapter(11, { lastPageRead: 2, lastReadAt: later() }),
      chapter(12, { lastPageRead: 2, isRead: true, lastReadAt: later() }),
    ]);
    await syncPendingProgress(client);
    expect(sent()).toEqual([{ id: 10, isRead: true }]);
    expect([10, 11, 12].map((id) => pendingEntry(id))).toEqual([undefined, undefined, undefined]);
  });

  it('drops what the server already has and chapters that are gone', async () => {
    await failToSave(10, 7);
    await failToSave(11, 7);
    server([chapter(10, { lastPageRead: 7 })]);
    await syncPendingProgress(client);
    expect(sent()).toEqual([]);
    expect(pendingEntry(10)).toBeUndefined();
    expect(pendingEntry(11)).toBeUndefined();
  });

  it('leaves alone a chapter marked as unread by hand', async () => {
    await failToSave(10, 19, true);
    await failToSave(11, 4);
    forgetPending([10]);
    server([chapter(10), chapter(11)]);
    await syncPendingProgress(client);
    expect(sent()).toEqual([{ id: 11, lastPageRead: 4 }]);
  });

  it('survives a corrupt storage', async () => {
    localStorage.setItem('lector.pending-progress', '{nope');
    expect(pendingEntry(10)).toBeUndefined();
    await expect(syncPendingProgress(client)).resolves.toBeUndefined();
    await failToSave(10, 3);
    expect(pendingEntry(10)).toMatchObject({ lastPageRead: 3 });
  });

  it('never sends to another account', async () => {
    await failToSave(10, 7);
    server();
    executeMock.mockImplementationOnce((async () => {
      useAuthStore.setState({ userId: 2 });
      return { chapters: { nodes: [chapter(10)] } };
    }) as never);
    await syncPendingProgress(client);
    expect(sent()).toEqual([]);
  });

  it('is forgotten when another account signs in', async () => {
    await failToSave(10, 7);
    const token = `x.${btoa(JSON.stringify({ sub: '2' }))}.y`;
    useAuthStore.getState().setTokens(token, 'refresh');
    expect(pendingEntry(10)).toBeUndefined();
    useAuthStore.getState().clearAuth();
  });

  it('opens the reader at the pending page', async () => {
    await failToSave(10, 7);
    const reading = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    reading.setQueryData(['chapter', 10], { ...chapter(10, { lastPageRead: 1 }), manga: { title: 'M' } });
    reading.setQueryData(['chapterPages', 10], ['/1']);
    reading.setQueryData(['mangaChapters', 1], []);
    reading.setQueryData(['manga', 1], {});
    const router = createMemoryRouter([{ path: '/manga/:mangaId/chapter/:chapterId', element: <ReaderPage /> }], {
      initialEntries: ['/manga/1/chapter/10'],
    });
    render(
      <QueryClientProvider client={reading}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    expect(screen.getByText('page 7')).toBeTruthy();
  });

  it('tells apart a wrong address instead of rendering forever', () => {
    const router = createMemoryRouter([{ path: '/manga/:mangaId/chapter/:chapterId', element: <ReaderPage /> }], {
      initialEntries: ['/manga/1/chapter/nope'],
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    expect(screen.getByText('Ruta de capítulo no válida.')).toBeTruthy();
  });
});

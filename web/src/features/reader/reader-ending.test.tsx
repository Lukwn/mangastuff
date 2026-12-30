import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { RouterProvider, createMemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChapterListItemFragment, MangaDetailFragment } from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { ReaderSession } from './reader-session';

vi.mock('../../lib/graphql-client', () => ({ execute: vi.fn(async () => ({})) }));
// The end panel without the pages above it, which happy-dom cannot lay out.
vi.mock('./cascade/cascade-reader', () => ({ CascadeReader: ({ footer }: { footer: ReactNode }) => footer }));

const chapter = {
  id: 2,
  name: 'Chapter 2',
  chapterNumber: 2,
  sourceOrder: 2,
  isRead: false,
  lastPageRead: 0,
  lastReadAt: '0',
} as ChapterListItemFragment;
const chapters = [{ ...chapter, id: 1, chapterNumber: 1, sourceOrder: 1, isRead: true }, chapter];

function Ending() {
  return <p>ending {JSON.stringify(useLocation().state)}</p>;
}

function renderSession(status: MangaDetailFragment['status']) {
  const router = createMemoryRouter(
    [
      {
        path: '/manga/:mangaId/chapter/:chapterId',
        element: (
          <ReaderSession
            mangaId={7}
            mangaTitle="The series"
            manga={{ id: 7, title: 'The series', status, meta: [], genre: [] } as unknown as MangaDetailFragment}
            chapter={chapter}
            pages={['/1']}
            adjacent={{ previous: chapters[0], next: undefined }}
            chapters={chapters}
            startAtEnd={false}
            visitPage={undefined}
          />
        ),
      },
      { path: '/manga/:mangaId/fin', element: <Ending /> },
    ],
    { initialEntries: ['/manga/7/chapter/2'] },
  );
  // Nothing of the warm-up leaves the test.
  const client = new QueryClient({ defaultOptions: { queries: { queryFn: async () => [], retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

vi.mock('../ending/ending-warmup', () => ({ EndingWarmup: () => null }));

describe('the end of a series in the reader', () => {
  beforeEach(() => {
    vi.mocked(execute).mockClear();
    vi.stubGlobal('scrollTo', vi.fn());
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('says there is no more while the series goes on', () => {
    renderSession('ONGOING');
    expect(screen.getByText('No hay más')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Ver el final/ })).toBeNull();
  });

  it('leads to the closing page of a finished one', async () => {
    renderSession('COMPLETED');
    expect(screen.queryByText('No hay más')).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: /Ver el final/ }));
    expect(await screen.findByText('ending {"justRead":2}')).toBeTruthy();
    expect(vi.mocked(execute)).toHaveBeenCalledWith(
      expect.anything(),
      { id: 2, lastPageRead: 0, isRead: true },
      { keepalive: false },
    );
  });
});

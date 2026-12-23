import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FetchChapterPagesDocument,
  GlobalMetasDocument,
  IssueChaptersDocument,
  LibraryMangasDocument,
  MangaChaptersDocument,
  ReaderChapterDocument,
} from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { issueChapter, libraryManga, savedRecord } from '../issue/test-fixtures';
import { ReaderPage } from './reader-page';

vi.mock('../../lib/graphql-client', () => ({ execute: vi.fn() }));
// The end panel without the pages above it, which happy-dom cannot lay out.
vi.mock('./cascade/cascade-reader', () => ({ CascadeReader: ({ footer }: { footer: ReactNode }) => footer }));

const chapters = [
  issueChapter(101, 1, 11),
  issueChapter(102, 1, 12),
  issueChapter(103, 1, 13),
  issueChapter(201, 2, 21),
];

function renderReader(path: string) {
  const router = createMemoryRouter([{ path: '/manga/:mangaId/chapter/:chapterId', element: <ReaderPage /> }, { path: '*', element: null }], {
    initialEntries: [{ pathname: path, state: { issue: true } }],
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

describe('the reader inside the issue', () => {
  beforeEach(() => {
    vi.stubGlobal('scrollTo', vi.fn());
    const record = savedRecord([
      { manga: 1, chapters: [101, 102] },
      { manga: 2, chapters: [201] },
    ]);
    vi.mocked(execute).mockImplementation(async (document, variables) => {
      const asked = variables as { id?: number; mangaId?: number } | undefined;
      if ((document as unknown) === ReaderChapterDocument) {
        const chapter = chapters.find((item) => item.id === asked?.id)!;
        return { chapter: { ...chapter, manga: { id: chapter.mangaId, title: 'A series' } } } as never;
      }
      if ((document as unknown) === MangaChaptersDocument) {
        return { chapters: { nodes: chapters.filter((item) => item.mangaId === asked?.mangaId) } } as never;
      }
      if ((document as unknown) === FetchChapterPagesDocument) return { fetchChapterPages: { pages: ['/1'] } } as never;
      if ((document as unknown) === LibraryMangasDocument) {
        return { mangas: { nodes: [libraryManga(1, 'First'), libraryManga(2, 'Second')] } } as never;
      }
      if ((document as unknown) === IssueChaptersDocument) return { chapters: { nodes: chapters } } as never;
      if ((document as unknown) === GlobalMetasDocument) {
        return { metas: { nodes: [{ key: 'lector.issue', value: record }] } } as never;
      }
      return {} as never;
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('keeps the issue from one chapter of a series to the next', async () => {
    const router = renderReader('/manga/1/chapter/101');
    fireEvent.click(await screen.findByRole('link', { name: 'Siguiente: Chapter 12' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/manga/1/chapter/102'));
    expect(router.state.location.state).toEqual({ issue: true });
  });

  it('goes to the title page of the next series after the last chapter of one', async () => {
    const router = renderReader('/manga/1/chapter/102');
    fireEvent.click(await screen.findByRole('link', { name: 'Siguiente serie: Second' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/numero/2'));
    expect(router.state.location.state).toEqual({ issue: true });
    expect(router.state.historyAction).toBe('REPLACE');
    expect(vi.mocked(execute)).toHaveBeenCalledWith(
      expect.anything(),
      { id: 102, lastPageRead: 0, isRead: true },
      { keepalive: false },
    );
  });

  it('closes the magazine after the last series', async () => {
    const router = renderReader('/manga/2/chapter/201');
    fireEvent.click(await screen.findByRole('link', { name: 'Cerrar la revista' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/numero/fin'));
  });

  it('leaves the issue for a chapter outside it', async () => {
    const router = renderReader('/manga/1/chapter/102');
    await screen.findByRole('link', { name: 'Siguiente serie: Second' });
    expect(screen.getAllByRole('link', { name: 'Volver al número' })).toHaveLength(2);
    fireEvent.change(screen.getByRole('combobox', { name: 'Capítulo' }), { target: { value: '103' } });
    await waitFor(() => expect(router.state.location.pathname).toBe('/manga/1/chapter/103'));
    expect(router.state.location.state).toBeNull();
    expect(await screen.findAllByRole('link', { name: 'Volver a la ficha' })).toHaveLength(2);
  });
});

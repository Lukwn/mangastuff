import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LibraryMangasDocument, MangaDocument } from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { fetchMangaStaff, fetchStaff } from '../home/anilist-client';
import { AuthorPage } from './author-page';

vi.mock('../../lib/graphql-client', () => ({ execute: vi.fn() }));
vi.mock('../home/anilist-client', async (original) => ({
  ...(await original<typeof import('../home/anilist-client')>()),
  fetchMangaStaff: vi.fn(),
  fetchStaff: vi.fn(),
}));

const manga = {
  id: 7,
  title: 'Death Note',
  author: 'Ohba Tsugumi',
  artist: 'Obata Takeshi',
  thumbnailUrl: '/thumbnail',
  meta: [{ key: 'lector.anilistId', value: '100' }],
};
const owned = {
  ...manga,
  unreadCount: 3,
  downloadCount: 0,
  firstUnreadChapter: null,
  latestReadChapter: { chapterNumber: 40 },
  lastReadChapter: { lastReadAt: '1760000000' },
};
const media = (id: number, title: string, year: number) => ({
  id,
  title: { english: title, romaji: null, native: null },
  synonyms: [],
  coverImage: { extraLarge: `/${id}.jpg`, large: null },
  bannerImage: null,
  averageScore: null,
  countryOfOrigin: 'JP',
  format: 'MANGA',
  startDate: { year },
});
const person = (id: number, full: string) => ({ id, name: { full, native: null } });
const profile = (id: number, full: string, works: [string, ReturnType<typeof media>][]) => ({
  staff: { ...person(id, full), yearsActive: [1988] },
  works: works.map(([staffRole, node]) => ({ staffRole, node })),
});

function renderPage() {
  const router = createMemoryRouter([{ path: '/manga/:mangaId/autor', element: <AuthorPage /> }], {
    initialEntries: [{ pathname: '/manga/7/autor', state: { author: 'Ohba Tsugumi' } }],
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

describe('AuthorPage', () => {
  beforeEach(() => {
    vi.mocked(execute).mockImplementation(async (document) => {
      if ((document as unknown) === MangaDocument) return { manga } as never;
      if ((document as unknown) === LibraryMangasDocument) return { mangas: { nodes: [owned] } } as never;
      return {} as never;
    });
    vi.mocked(fetchMangaStaff).mockResolvedValue([
      { role: 'Art', node: person(2, 'Takeshi Obata') },
      { role: 'Story', node: person(1, 'Tsugumi Ohba') },
    ]);
    vi.mocked(fetchStaff).mockImplementation(async (id) =>
      id === 1
        ? (profile(1, 'Tsugumi Ohba', [
            ['Story', media(100, 'Death Note (AniList)', 2003)],
            ['Story', media(101, 'Bakuman', 2008)],
          ]) as never)
        : (profile(2, 'Takeshi Obata', [['Art', media(102, 'Hikaru no Go', 1998)]]) as never),
    );
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('shows the library first, with progress, and then the rest with year and role', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'En tu biblioteca' })).toBeTruthy();
    const headings = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual(['En tu biblioteca', 'Por descubrir']);
    expect(screen.getByText('Vas por el 40')).toBeTruthy();
    expect(screen.getByText('2 obras, 1 en tu biblioteca')).toBeTruthy();
    expect(screen.getByText('En activo desde 1988')).toBeTruthy();
    expect(screen.getByText('2008 · Guion')).toBeTruthy();
  });

  it('chooses the tapped creator and switches to the other one', async () => {
    const router = renderPage();
    const other = await screen.findByRole('button', { name: 'Takeshi Obata' });
    expect(screen.getByRole('button', { name: 'Tsugumi Ohba' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(other);
    expect(await screen.findByText('1998 · Dibujo')).toBeTruthy();
    expect(screen.getByText('1 obra')).toBeTruthy();
    expect(router.state.location.search).toBe('?id=2');
  });

  it('offers the sources when AniList has no creators', async () => {
    vi.mocked(fetchMangaStaff).mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText('AniList no tiene fichado a este autor.')).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Buscar «Ohba Tsugumi» en las fuentes' });
    expect(link.getAttribute('href')).toBe('/browse/search?q=Ohba%20Tsugumi');
  });

  it('shows the error and retries', async () => {
    vi.mocked(fetchMangaStaff).mockRejectedValueOnce(new Error('AniList caído'));
    renderPage();
    expect((await screen.findByRole('alert')).textContent).toContain('AniList caído');
    expect(screen.getByRole('link', { name: 'Buscar «Ohba Tsugumi» en las fuentes' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('heading', { name: 'Por descubrir' })).toBeTruthy();
  });
});

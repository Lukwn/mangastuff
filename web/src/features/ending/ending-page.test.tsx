import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GlobalMetasDocument,
  LibraryMangasDocument,
  MangaChaptersDocument,
  MangaDocument,
} from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { listClips } from '../clips/clips-api';
import { fetchVolumes } from '../covers/covers-api';
import { fetchMediaConnections } from '../home/anilist-client';
import { EndingPage } from './ending-page';

vi.mock('../../lib/graphql-client', () => ({ execute: vi.fn() }));
vi.mock('../clips/clips-api', () => ({ listClips: vi.fn() }));
vi.mock('../covers/covers-api', () => ({ fetchVolumes: vi.fn() }));
vi.mock('../home/anilist-client', async (original) => ({
  ...(await original<typeof import('../home/anilist-client')>()),
  fetchMediaArt: vi.fn(async () => ({
    title: { english: null, romaji: null },
    bannerImage: null,
    coverImage: { extraLarge: null },
  })),
  fetchMediaConnections: vi.fn(),
}));

const manga = {
  id: 7,
  title: 'The series',
  author: 'Some author',
  status: 'COMPLETED',
  inLibrary: true,
  thumbnailUrl: '/thumbnail',
  genre: [],
  meta: [{ key: 'lector.anilistId', value: '31668' }],
};
const chapter = (id: number, isRead: boolean) => ({
  id,
  name: `Chapter ${id}`,
  chapterNumber: id,
  sourceOrder: id,
  isRead,
  lastReadAt: isRead ? '1760000000' : '0',
});
const volume = (number: number) => ({
  volume: String(number),
  covers: [{ locale: 'en', imageUrl: `/volumes/${number}.jpg` }],
  chapters: [number, number] as [number, number],
});
const media = {
  id: 99,
  title: { english: 'Another one', romaji: null, native: null },
  synonyms: [],
  coverImage: { extraLarge: '/another.jpg', large: null },
};

let chapters = [chapter(1, true), chapter(2, true)];

function renderPage(state?: unknown) {
  const router = createMemoryRouter(
    [
      { path: '/manga/:mangaId', element: <p>the manga page</p> },
      { path: '/manga/:mangaId/fin', element: <EndingPage /> },
    ],
    { initialEntries: [{ pathname: '/manga/7/fin', state }] },
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('EndingPage', () => {
  beforeEach(() => {
    chapters = [chapter(1, true), chapter(2, true)];
    vi.stubGlobal('scrollTo', vi.fn());
    vi.mocked(execute).mockImplementation(async (document) => {
      if ((document as unknown) === MangaDocument) return { manga } as never;
      if ((document as unknown) === MangaChaptersDocument) return { chapters: { nodes: chapters } } as never;
      if ((document as unknown) === LibraryMangasDocument) return { mangas: { nodes: [] } } as never;
      if ((document as unknown) === GlobalMetasDocument) return { metas: { nodes: [] } } as never;
      return {} as never;
    });
    vi.mocked(listClips).mockResolvedValue([
      { id: 'c1', mangaId: 7, chapterId: 1, chapterName: 'Chapter 1', page: 2, width: 400, height: 600, imageUrl: '/c1' },
    ] as never);
    vi.mocked(fetchVolumes).mockResolvedValue([volume(1), volume(2)]);
    vi.mocked(fetchMediaConnections).mockResolvedValue({ recommendations: [media], relations: [] } as never);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('shows every section', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Fin' })).toBeTruthy();
    expect(screen.getByText('2 capítulos')).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'De tomo en tomo' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Tomo / })).toHaveLength(2);
    expect(screen.getByRole('heading', { name: 'Lo que recortaste' })).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'Y ahora' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ver más' })).toBeTruthy();
    expect(screen.getByAltText('Portada de The series').getAttribute('src')).toBe('/volumes/2.jpg');
    expect(screen.getByRole('link', { name: 'Cambiar la portada' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Releer desde el principio' }).getAttribute('href')).toBe('/manga/7/chapter/1');
  });

  it('puts the sequel first, even without recommendations', async () => {
    const sequel = { ...media, id: 100, type: 'MANGA', title: { english: 'Part two', romaji: null, native: null } };
    vi.mocked(fetchMediaConnections).mockResolvedValue({
      recommendations: [],
      relations: [{ relationType: 'SEQUEL', media: sequel }],
    } as never);
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Part two' })).toBeTruthy();
    expect(screen.getByText('La historia sigue aquí.')).toBeTruthy();
  });

  it('keeps a recommendation beside the sequel, without repeating it', async () => {
    const sequel = { ...media, id: 100, type: 'MANGA', title: { english: 'Part two', romaji: null, native: null } };
    vi.mocked(fetchMediaConnections).mockResolvedValue({
      recommendations: [sequel, media],
      relations: [{ relationType: 'SEQUEL', media: sequel }],
    } as never);
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Part two' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Another one' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Part two' })).toBeNull();
  });

  it('leaves out what there is nothing for', async () => {
    vi.mocked(fetchVolumes).mockResolvedValue([]);
    vi.mocked(listClips).mockResolvedValue([]);
    vi.mocked(fetchMediaConnections).mockResolvedValue({ recommendations: [], relations: [] });
    renderPage();
    expect((await screen.findByAltText('Portada de The series')).getAttribute('src')).toBe('/thumbnail');
    expect(screen.queryByRole('heading', { name: 'De tomo en tomo' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Lo que recortaste' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Y ahora' })).toBeNull();
  });

  it('goes to the manga when the series is not finished', async () => {
    chapters = [chapter(1, true), chapter(2, false)];
    renderPage();
    expect(await screen.findByText('the manga page')).toBeTruthy();
  });

  it('counts the chapter the reader has just finished', async () => {
    chapters = [chapter(1, true), chapter(2, false)];
    renderPage({ justRead: 2 });
    expect(await screen.findByRole('heading', { name: 'Fin' })).toBeTruthy();
  });
});

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LibraryMangasDocument, MangaDocument, SetMangaMetasDocument } from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { listClips } from '../clips/clips-api';
import { CoverPage } from './cover-page';
import { fetchVolumes, uploadCover } from './covers-api';

vi.mock('../../lib/graphql-client', () => ({ execute: vi.fn() }));
vi.mock('../clips/clips-api', () => ({ listClips: vi.fn() }));
vi.mock('./covers-api', () => ({ uploadCover: vi.fn(), fetchVolumes: vi.fn(), MAX_COVER_BYTES: 1024 }));
vi.mock('../reader/clipping/cut-image', () => ({ encodeImage: vi.fn(async () => ({ image: 'AAAA' })) }));
vi.mock('../home/anilist-client', async (original) => ({
  ...(await original<typeof import('../home/anilist-client')>()),
  fetchMediaArt: vi.fn(async () => ({
    title: { english: 'English title', romaji: 'Romaji title' },
    bannerImage: null,
    coverImage: { extraLarge: null },
  })),
}));

const NEW = '22222222-2222-4222-8222-222222222222';
const manga = {
  id: 7,
  title: 'Source title',
  thumbnailUrl: '/api/v1/manga/7/thumbnail',
  meta: [{ key: 'lector.anilistId', value: '31668' }],
};
const clip = { id: 'c1', mangaId: 7, chapterName: 'Capítulo 1', page: 2, width: 400, height: 600, imageUrl: '/c1' };

function renderPicker(entry = '/manga/7/portada') {
  const router = createMemoryRouter(
    [
      { path: '/manga/:mangaId', element: <p>the manga page</p> },
      { path: '/manga/:mangaId/portada', element: <CoverPage /> },
    ],
    { initialEntries: [entry] },
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const saveButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Usar esta portada' });

describe('CoverPage', () => {
  beforeEach(() => {
    vi.mocked(execute).mockReset();
    vi.mocked(execute).mockImplementation(async (document) => {
      if ((document as unknown) === MangaDocument) return { manga } as never;
      if ((document as unknown) === LibraryMangasDocument) return { mangas: { nodes: [] } } as never;
      return {} as never;
    });
    vi.mocked(listClips).mockResolvedValue([clip, { ...clip, id: 'other', mangaId: 8 }] as never);
    vi.mocked(fetchVolumes).mockReset();
    vi.mocked(fetchVolumes).mockResolvedValue([
      { volume: '1', covers: [{ locale: 'en', imageUrl: '/api/clips/volumes/m/1.jpg' }], chapters: null },
    ]);
    vi.mocked(uploadCover).mockReset();
    vi.mocked(uploadCover).mockResolvedValue({ id: NEW, imageUrl: `/api/clips/covers/${NEW}` });
    vi.stubGlobal(
      'Image',
      class {
        src = '';
        naturalWidth = 800;
        naturalHeight = 1200;
        async decode() {}
      },
    );
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('saves the chosen volume and leaves', async () => {
    renderPicker();
    const volume = await screen.findByRole('button', { name: 'Tomo 1' });
    expect(saveButton().disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'La original' })).toBeNull();

    fireEvent.click(volume);
    await waitFor(() => expect(saveButton().disabled).toBe(false));
    expect(volume.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(saveButton());

    expect(await screen.findByText('the manga page')).toBeTruthy();
    expect(fetchVolumes).toHaveBeenCalledWith(31668, ['English title', 'Romaji title', 'Source title'], expect.anything());
    expect(vi.mocked(execute)).toHaveBeenCalledWith(SetMangaMetasDocument, {
      items: [{ mangaIds: [7], metas: [{ key: 'lector.cover', value: NEW }] }],
    });
  });

  it('starts on the clippings when there are no volumes', async () => {
    vi.mocked(fetchVolumes).mockResolvedValue([]);
    renderPicker();
    expect(await screen.findByRole('button', { name: 'Capítulo 1, página 3' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Tus recortes' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getAllByRole('button', { name: /página/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole('tab', { name: 'Tomos' }));
    expect(screen.getByText('No hay portadas de sus tomos.')).toBeTruthy();
  });

  it('opens with the clipping of the address chosen', async () => {
    renderPicker('/manga/7/portada?recorte=c1');
    const chosen = await screen.findByRole('button', { name: 'Capítulo 1, página 3' });
    expect(chosen.getAttribute('aria-pressed')).toBe('true');
    await waitFor(() => expect(saveButton().disabled).toBe(false));
  });
});

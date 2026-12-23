import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type ChapterListItemFragment,
  DownloadStatusDocument,
  UpdateChaptersDocument,
} from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { fetchVolumes, type Volume } from '../covers/covers-api';
import { ChapterList } from './chapter-list';
import { useMangaPageSettings } from './manga-settings';

vi.mock('../../lib/graphql-client', () => ({ execute: vi.fn() }));
vi.mock('../covers/covers-api', () => ({ fetchVolumes: vi.fn() }));
vi.mock('../home/anilist-client', async (original) => ({
  ...(await original<typeof import('../home/anilist-client')>()),
  fetchMediaArt: vi.fn(async () => ({
    title: { english: 'English title', romaji: 'Romaji title' },
    bannerImage: null,
    coverImage: { extraLarge: null },
  })),
}));

const manga = {
  id: 7,
  title: 'Source title',
  thumbnailUrl: '/api/v1/manga/7/thumbnail',
  genre: [],
  meta: [{ key: 'lector.anilistId', value: '31668' }],
};

/** Chapters 1 to 6, the first four read. */
const chapters = Array.from(
  { length: 6 },
  (_, index) =>
    ({
      id: index + 1,
      name: `Capítulo ${index + 1}`,
      chapterNumber: index + 1,
      sourceOrder: index,
      scanlator: null,
      uploadDate: '0',
      isRead: index < 4,
      isBookmarked: false,
      isDownloaded: false,
      lastPageRead: 0,
      pageCount: 0,
    }) as ChapterListItemFragment,
);

const volumes: Volume[] = [1, 2, 3].map((volume) => ({
  volume: String(volume),
  covers: [{ locale: 'es', imageUrl: `/api/clips/volumes/m/${volume}.jpg` }],
  chapters: [volume * 2 - 1, volume * 2],
}));

function renderList() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ChapterList manga={manga} chapters={chapters} nextChapterId={5} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const rows = () => screen.queryAllByTestId('chapter-row').map((row) => row.querySelector('a')!.getAttribute('href'));
const hrefs = (...ids: number[]) => ids.map((id) => `/manga/7/chapter/${id}`);
const selected = (name: string) => screen.getByRole('tab', { name }).getAttribute('aria-selected');

describe('ChapterList by volumes', () => {
  beforeEach(() => {
    useMangaPageSettings.setState({ view: 'volumes', chaptersDescending: true, hideRead: false });
    vi.mocked(execute).mockReset();
    vi.mocked(execute).mockImplementation(async (document) => {
      if ((document as unknown) === DownloadStatusDocument) {
        return { downloadStatus: { state: 'STOPPED', queue: [] } } as never;
      }
      return { updateChapters: { chapters: [] } } as never;
    });
    vi.mocked(fetchVolumes).mockReset();
    vi.mocked(fetchVolumes).mockResolvedValue(volumes);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('opens the volume of the next chapter, and another one on a click', async () => {
    renderList();
    const third = await screen.findByRole('button', { name: 'Tomo 3, sin leer' });
    expect(third.getAttribute('aria-pressed')).toBe('true');
    expect(rows()).toEqual(hrefs(5, 6));
    expect(screen.getByRole('link', { name: 'Empezar el tomo' }).getAttribute('href')).toBe('/manga/7/chapter/5');
    expect(screen.queryByRole('button', { name: 'Ocultar leídos' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Tomo 1, leído' }));
    expect(rows()).toEqual(hrefs(1, 2));
    expect(screen.getByRole('link', { name: 'Releer el tomo' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Marcar como leído' })).toBeNull();
  });

  it('moves among volumes with the arrows and marks one as read', async () => {
    renderList();
    const third = await screen.findByRole('button', { name: 'Tomo 3, sin leer' });
    fireEvent.keyDown(third, { key: 'ArrowLeft' });
    expect(screen.getByRole('button', { name: 'Tomo 2, leído' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(third);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Marcar como leído' })));
    expect(execute).toHaveBeenCalledWith(UpdateChaptersDocument, expect.objectContaining({ ids: [5, 6] }));
  });

  it('switches to the list and remembers it', async () => {
    const first = renderList();
    fireEvent.click(await screen.findByRole('tab', { name: 'Capítulos' }));
    expect(rows()).toEqual(hrefs(6, 5, 4, 3, 2, 1));
    expect(useMangaPageSettings.getState().view).toBe('chapters');
    first.unmount();

    renderList();
    await screen.findByRole('tab', { name: 'Tomos' });
    expect(selected('Capítulos')).toBe('true');
    expect(rows()).toHaveLength(6);
  });

  it('is the plain list without volumes', async () => {
    vi.mocked(fetchVolumes).mockResolvedValue([]);
    renderList();
    await screen.findAllByTestId('chapter-row');
    expect(rows()).toHaveLength(6);
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Capítulos' })).toBeTruthy();
  });

  it('gives up waiting after 2.5 s, and later volumes do not take the place of the list', async () => {
    vi.useFakeTimers();
    let arrive: (value: Volume[]) => void = () => undefined;
    vi.mocked(fetchVolumes).mockReturnValue(new Promise((resolve) => (arrive = resolve)));
    renderList();

    await act(() => vi.advanceTimersByTimeAsync(2499));
    expect(screen.getByText('Buscando sus tomos…')).toBeTruthy();
    expect(rows()).toEqual([]);

    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(screen.queryByText('Buscando sus tomos…')).toBeNull();
    expect(rows()).toHaveLength(6);

    await act(async () => {
      arrive(volumes);
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(selected('Capítulos')).toBe('true');
    expect(rows()).toHaveLength(6);

    fireEvent.click(screen.getByRole('tab', { name: 'Tomos' }));
    expect(rows()).toEqual(hrefs(5, 6));
  });
});

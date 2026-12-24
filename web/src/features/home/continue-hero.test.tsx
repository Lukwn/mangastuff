import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rememberFrontBanner } from '../../lib/front-banner';
import type { LibraryManga } from '../library/library-utils';
import { ContinueHero } from './continue-hero';

vi.mock('./manga-art', () => ({ useMangaArtState: () => ({ art: undefined, settled: true }) }));
vi.mock('../manga/manga-queries', () => ({
  mangaChaptersQueryOptions: (id: number) => ({ queryKey: ['chapters', id], queryFn: () => [] }),
}));

const manga = (chapterNumber: number) =>
  ({
    id: 1,
    title: 'Front',
    thumbnailUrl: '/cover.jpg',
    meta: [],
    genre: [],
    unreadCount: 2,
    firstUnreadChapter: { id: 9, name: 'Extra', chapterNumber, lastPageRead: 0, pageCount: -1, fetchedAt: '0' },
  }) as unknown as LibraryManga;

const screenIs = (wide: boolean) =>
  vi.stubGlobal('matchMedia', () => ({
    matches: wide,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));

const renderHero = (chapterNumber = 59) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <ContinueHero manga={manga(chapterNumber)} />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe('ContinueHero', () => {
  beforeEach(() => {
    localStorage.clear();
    screenIs(true);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('prints the number over the banner, without the cover', () => {
    rememberFrontBanner(1, '/banner.jpg');
    const { container } = renderHero();
    expect(screen.getByText('59').textContent).toBe('Capítulo 59');
    expect(screen.getByRole('link', { name: 'Seguir leyendo' })).toBeTruthy();
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/banner.jpg');
    expect(screen.queryByAltText('Portada de Front')).toBeNull();
    expect(container.querySelector('[data-tome]')).toBeNull();
  });

  it('shows the cover without a banner', () => {
    const { container } = renderHero();
    expect(screen.getByAltText('Portada de Front').getAttribute('src')).toBe('/cover.jpg');
    expect(screen.getByRole('link', { name: 'Seguir leyendo' })).toBeTruthy();
    expect(container.querySelector('[data-tome]')).not.toBeNull();
  });

  it('keeps the cover and the usual button on a phone', () => {
    screenIs(false);
    rememberFrontBanner(1, '/banner.jpg');
    renderHero();
    expect(screen.getByAltText('Portada de Front')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Seguir por el 59' })).toBeTruthy();
    expect(screen.queryByText('59')).toBeNull();
  });

  it('names a chapter the source does not number', () => {
    renderHero(-1);
    expect(screen.queryByText('Capítulo')).toBeNull();
    expect(screen.getByRole('link', { name: 'Seguir por Extra' })).toBeTruthy();
  });
});

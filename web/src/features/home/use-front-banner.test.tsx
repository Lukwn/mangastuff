import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFrontBanner, rememberFrontBanner } from '../../lib/front-banner';
import type { MediaArt } from './anilist-client';
import { useFrontBanner } from './use-front-banner';

const state = vi.hoisted(() => ({ art: undefined as unknown, settled: false }));
vi.mock('./manga-art', () => ({ useMangaArtState: () => ({ art: state.art, settled: state.settled }) }));

const art = (bannerImage: string | null): MediaArt => ({
  title: { romaji: null, english: null },
  bannerImage,
  coverImage: { extraLarge: null },
});

const render = (meta: { key: string; value: string }[] = []) =>
  renderHook(() => useFrontBanner({ id: 1, title: 'Manga', meta }));

describe('useFrontBanner', () => {
  beforeEach(() => {
    localStorage.clear();
    state.art = undefined;
    state.settled = false;
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('shows the cover to whoever chose it', () => {
    rememberFrontBanner(1, '/banner.jpg');
    state.art = art('/banner.jpg');
    state.settled = true;
    const own = '0b8f6a52-3c1e-4d0a-9f57-2a4c8e1b7d90';
    expect(render([{ key: 'lector.cover', value: own }]).result.current.banner).toBeNull();
    // Only the layout, so that the banner is looked up again without that cover.
    expect(readFrontBanner()).toEqual({ mangaId: null, banner: null });
  });

  it('keeps the remembered one during the visit and remembers the new one', () => {
    rememberFrontBanner(1, '/old.jpg');
    const { result, rerender } = render();
    expect(result.current.banner).toBe('/old.jpg');
    state.art = art('/new.jpg');
    state.settled = true;
    rerender();
    expect(result.current.banner).toBe('/old.jpg');
    expect(readFrontBanner()).toEqual({ mangaId: 1, banner: '/new.jpg' });
  });

  it('waits until AniList has answered', () => {
    rememberFrontBanner(2, '/of-another.jpg');
    const { result, rerender } = render();
    expect(result.current.banner).toBeUndefined();
    state.art = art('/banner.jpg');
    state.settled = true;
    rerender();
    expect(result.current.banner).toBe('/banner.jpg');
  });

  it('gives up after a while', () => {
    vi.useFakeTimers();
    const { result, rerender } = render();
    act(() => vi.advanceTimersByTime(2499));
    expect(result.current.banner).toBeUndefined();
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.banner).toBeNull();
    state.art = art('/late.jpg');
    state.settled = true;
    rerender();
    expect(result.current.banner).toBeNull();
  });

  it('falls back to the cover when the banner does not load', () => {
    rememberFrontBanner(1, '/broken.jpg');
    const { result } = render();
    act(() => result.current.onError());
    expect(result.current.banner).toBeNull();
  });

  it('remembers nothing without art', () => {
    state.settled = true;
    expect(render().result.current.banner).toBeNull();
    expect(readFrontBanner()).toBeNull();
  });
});

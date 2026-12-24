import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sharpCoverOf, useSharpestCover } from './sharpest-cover';

const WIDTHS: Record<string, number> = { '/source.jpg': 300, '/big-source.jpg': 900, '/anilist.jpg': 600 };

class FakeImage {
  src = '';
  get naturalWidth() {
    return WIDTHS[this.src] ?? 0;
  }
  decode() {
    return Promise.resolve();
  }
}

const storedCovers = () => JSON.parse(localStorage.getItem('lector.sharp-covers') ?? '[]') as [number, string][];
const decided = () => act(() => new Promise<void>((resolve) => setTimeout(resolve)));

function renderCover(mangaId: number, cover: string, alternative?: string, meta: { key: string; value: string }[] = []) {
  return renderHook(() => useSharpestCover({ id: mangaId, thumbnailUrl: cover, meta }, alternative));
}

// Each test has its own manga: the store is also kept in memory.
describe('useSharpestCover', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('Image', FakeImage);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('keeps showing the cover after finding a sharper one', async () => {
    const { result } = renderCover(1, '/source.jpg', '/anilist.jpg');
    expect(result.current.src).toBe('/source.jpg');
    await decided();
    expect(storedCovers()).toContainEqual([1, '/anilist.jpg']);
    expect(result.current.src).toBe('/source.jpg');
  });

  it('shows the remembered one from the next visit, without waiting for the alternative', async () => {
    renderCover(2, '/source.jpg', '/anilist.jpg').unmount();
    const first = renderCover(2, '/source.jpg', '/anilist.jpg');
    await decided();
    first.unmount();
    expect(renderCover(2, '/source.jpg').result.current.src).toBe('/anilist.jpg');
  });

  it('remembers nothing when the source is wider', async () => {
    const { result } = renderCover(3, '/big-source.jpg', '/anilist.jpg');
    await decided();
    expect(storedCovers().map(([id]) => id)).not.toContain(3);
    expect(result.current.src).toBe('/big-source.jpg');
  });

  it('always shows an own cover, without measuring or forgetting what was remembered', async () => {
    const before = renderCover(5, '/source.jpg', '/anilist.jpg');
    await decided();
    before.unmount();
    const own = '0b8f6a52-3c1e-4d0a-9f57-2a4c8e1b7d90';
    const { result } = renderCover(5, '/big-source.jpg', '/anilist.jpg', [{ key: 'lector.cover', value: own }]);
    expect(result.current.src).toBe(`/api/clips/covers/${own}`);
    act(() => result.current.onError());
    await decided();
    expect(result.current.src).toBe(`/api/clips/covers/${own}`);
    expect(storedCovers()).toContainEqual([5, '/anilist.jpg']);
  });

  it('goes back to the cover and forgets when the remembered one fails', async () => {
    const first = renderCover(4, '/source.jpg', '/anilist.jpg');
    await decided();
    first.unmount();
    const { result } = renderCover(4, '/source.jpg');
    act(() => result.current.onError());
    expect(result.current.src).toBe('/source.jpg');
    expect(storedCovers().map(([id]) => id)).not.toContain(4);
  });
});

describe('sharpCoverOf', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('Image', FakeImage);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('takes the own cover, else the remembered sharp one, else the thumbnail', async () => {
    const manga = { id: 6, thumbnailUrl: '/source.jpg', meta: [] };
    expect(sharpCoverOf(manga)).toBe('/source.jpg');
    renderCover(6, '/source.jpg', '/anilist.jpg');
    await decided();
    expect(sharpCoverOf(manga)).toBe('/anilist.jpg');
    const own = '0b8f6a52-3c1e-4d0a-9f57-2a4c8e1b7d90';
    expect(sharpCoverOf({ ...manga, meta: [{ key: 'lector.cover', value: own }] })).toBe(`/api/clips/covers/${own}`);
    expect(sharpCoverOf({ id: 7, thumbnailUrl: null, meta: [] })).toBeNull();
  });
});

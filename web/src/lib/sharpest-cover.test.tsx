import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSharpestCover } from './sharpest-cover';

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

function renderCover(mangaId: number, cover: string, alternative?: string) {
  return renderHook(() => useSharpestCover(mangaId, cover, alternative));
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

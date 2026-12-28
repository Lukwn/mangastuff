import { afterEach, describe, expect, it, vi } from 'vitest';
import { clipFileName, downloadClip } from './clip-download';
import type { Clip } from './clips-api';

const clip = { id: 'c1', mangaTitle: 'Vagabond', chapterName: 'Cap. 1', page: 2 } as Clip;

describe('clipFileName', () => {
  it('takes the extension from the image', () => {
    expect(clipFileName(clip, 'image/webp')).toBe('Vagabond - Cap. 1, página 3.webp');
    expect(clipFileName(clip, 'image/jpeg')).toBe('Vagabond - Cap. 1, página 3.jpg');
    expect(clipFileName(clip, 'image/png')).toBe('Vagabond - Cap. 1, página 3.png');
    expect(() => clipFileName(clip, 'text/html')).toThrow('La imagen no tiene un formato conocido.');
  });

  it('replaces what a file name cannot have and cuts long parts', () => {
    const odd = { mangaTitle: 'Re:Zero / "A\\B"?*<>|\u0001', chapterName: 'x'.repeat(200), page: 0 };
    expect(clipFileName(odd, 'image/png')).toBe(`Re_Zero _ _A_B_______ - ${'x'.repeat(80)}, página 1.png`);
  });
});

describe('downloadClip', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('saves the image under its name', async () => {
    const fetch = vi.fn(async () => new Response('bytes', { headers: { 'Content-Type': 'image/webp' } }));
    vi.stubGlobal('fetch', fetch);
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });

    await downloadClip(clip);

    expect(fetch).toHaveBeenCalledWith('/api/clips/c1/image', expect.anything());
    expect(names).toEqual(['Vagabond - Cap. 1, página 3.webp']);
    expect(document.querySelector('a')).toBeNull();
  });

  it('rejects when the server does not give it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click');

    await expect(downloadClip(clip)).rejects.toThrow('Ya no existe.');
    expect(click).not.toHaveBeenCalled();
  });
});

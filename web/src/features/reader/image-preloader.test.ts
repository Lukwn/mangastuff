import { afterEach, describe, expect, it, vi } from 'vitest';
import { ImagePreloader } from './image-preloader';

afterEach(() => vi.unstubAllGlobals());

describe('ImagePreloader', () => {
  it('loads the failed images again on request', async () => {
    let online = false;
    vi.stubGlobal(
      'Image',
      class {
        src = '';
        decoding = '';
        naturalWidth = 1;
        naturalHeight = 1;
        decode = () => (online ? Promise.resolve() : Promise.reject(new Error('offline')));
      },
    );
    const listener = { onReady: vi.fn(), onError: vi.fn(), onRelease: vi.fn() };
    const preloader = new ImagePreloader(2, listener);
    preloader.setWanted(['/1', '/2']);
    await vi.waitFor(() => expect(listener.onError).toHaveBeenCalledTimes(2));

    online = true;
    expect(preloader.retryFailed()).toEqual(['/1', '/2']);
    await vi.waitFor(() => expect(listener.onReady).toHaveBeenCalledTimes(2));
    expect(preloader.retryFailed()).toEqual([]);
  });
});

import { useCallback, useEffect, useRef, useState } from 'react';
import { ImagePreloader, type ImageSize, type PreloadStatus } from './image-preloader';

/**
 * React binding for ImagePreloader. `wanted` is the prioritised window of URLs; the
 * returned map tells which of them are decoded ('ready') or failed ('error').
 */
export function usePreloadedImages(
  wanted: readonly string[],
  concurrency: number,
  onSize: (url: string, size: ImageSize, image: HTMLImageElement) => void,
) {
  const [status, setStatus] = useState<ReadonlyMap<string, PreloadStatus>>(() => new Map());
  const [preloader, setPreloader] = useState<ImagePreloader | null>(null);
  const onSizeRef = useRef(onSize);

  useEffect(() => {
    onSizeRef.current = onSize;
  });

  useEffect(() => {
    const instance = new ImagePreloader(concurrency, {
      onReady: (url, size, image) => {
        onSizeRef.current(url, size, image);
        setStatus((previous) => new Map(previous).set(url, 'ready'));
      },
      onError: (url) => setStatus((previous) => new Map(previous).set(url, 'error')),
      onRelease: (url) =>
        setStatus((previous) => {
          const next = new Map(previous);
          next.delete(url);
          return next;
        }),
    });
    setPreloader(instance);
    return () => {
      instance.dispose();
      setStatus(new Map());
    };
  }, [concurrency]);

  // Stable dependency for the effect: the array identity changes on every render.
  const wantedKey = wanted.join('\n');
  useEffect(() => {
    preloader?.setWanted(wantedKey ? wantedKey.split('\n') : []);
  }, [preloader, wantedKey]);

  // What failed for lack of network comes back with it.
  useEffect(() => {
    if (!preloader) return;
    const onOnline = () => {
      const urls = preloader.retryFailed();
      if (urls.length === 0) return;
      setStatus((previous) => {
        const next = new Map(previous);
        for (const url of urls) next.delete(url);
        return next;
      });
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [preloader]);

  const retry = useCallback(
    (url: string) => {
      setStatus((previous) => {
        const next = new Map(previous);
        next.delete(url);
        return next;
      });
      preloader?.retry(url);
    },
    [preloader],
  );

  return { status, retry };
}

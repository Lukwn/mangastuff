import { useEffect, useState } from 'react';

/**
 * The image with the most pixels, for illustrations that fill half a screen: sources and
 * AniList do not agree on which of them has the good one. The first, until the rest load.
 */
export function useSharpestImage(...urls: readonly (string | null | undefined)[]): string | undefined {
  const candidates = urls.filter((url): url is string => Boolean(url));
  const key = candidates.join('\n');
  const [best, setBest] = useState<{ key: string; url: string } | null>(null);

  useEffect(() => {
    const options = key.split('\n').filter(Boolean);
    if (options.length < 2) return;
    let alive = true;
    void Promise.all(
      options.map(async (url) => {
        const image = new Image();
        image.src = url;
        await image.decode().catch(() => undefined);
        return { url, width: image.naturalWidth };
      }),
    ).then((images) => {
      const widest = images.reduce((most, image) => (image.width > most.width ? image : most));
      if (alive && widest.width > 0) setBest({ key, url: widest.url });
    });
    return () => {
      alive = false;
    };
  }, [key]);

  return best?.key === key ? best.url : candidates[0];
}

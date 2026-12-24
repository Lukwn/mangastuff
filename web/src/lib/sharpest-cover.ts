import { useEffect, useState } from 'react';
import { crossOriginOf } from './cross-origin';
import { coverOf, ownCover } from './own-cover';

const STORAGE_KEY = 'lector.sharp-covers';
const MAX_STORED = 400;
let covers: Map<number, string> | null = null;

function stored(): Map<number, string> {
  if (covers) return covers;
  try {
    covers = new Map(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as [number, string][]);
  } catch {
    covers = new Map();
  }
  return covers;
}

function remember(mangaId: number, url: string | null): void {
  const known = stored();
  // Back to the end of the list: the oldest are the first to go.
  known.delete(mangaId);
  if (url) known.set(mangaId, url);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...known].slice(-MAX_STORED)));
  } catch {
    // Full or blocked storage: it lasts as long as the page.
  }
}

/** They tell which mangas were opened: they leave with the account. */
export function forgetSharpestCovers(): void {
  covers = null;
  localStorage.removeItem(STORAGE_KEY);
}

/** The cover to show of a manga without measuring anything: what earlier visits learnt. */
export function sharpCoverOf(manga: {
  id: number;
  thumbnailUrl?: string | null;
  meta: readonly { key: string; value: string }[];
}): string | null {
  return ownCover(manga.meta) ?? stored().get(manga.id) ?? coverOf(manga);
}

async function widthOf(url: string): Promise<number> {
  const image = new Image();
  image.crossOrigin = crossOriginOf(url) ?? null;
  image.src = url;
  await image.decode().catch(() => undefined);
  return image.naturalWidth;
}

/**
 * The cover with the most pixels, for illustrations that fill half a screen: sources and
 * AniList do not agree on which of them has the good one. They are often different drawings,
 * so what is on screen never changes: the better one is used from the next visit on.
 * An own cover was chosen by hand: it is shown as it is, and nothing is measured.
 */
export function useSharpestCover(
  manga: { id: number; thumbnailUrl?: string | null; meta: readonly { key: string; value: string }[] },
  alternative: string | null | undefined,
): { src: string | undefined; onError: () => void } {
  const mangaId = manga.id;
  const own = ownCover(manga.meta);
  const cover = own ? null : manga.thumbnailUrl;
  const [visit, setVisit] = useState(() => ({ mangaId, remembered: stored().get(mangaId) }));
  // Read once per manga, so that what is learnt during the visit does not show in it.
  if (visit.mangaId !== mangaId) setVisit({ mangaId, remembered: stored().get(mangaId) });

  useEffect(() => {
    if (!cover || !alternative) return;
    let alive = true;
    void Promise.all([widthOf(cover), widthOf(alternative)]).then(([width, alternativeWidth]) => {
      // An alternative that did not load says nothing about it.
      if (alive && alternativeWidth > 0) remember(mangaId, alternativeWidth > width ? alternative : null);
    });
    return () => {
      alive = false;
    };
  }, [mangaId, cover, alternative]);

  const onError = () => {
    if (!visit.remembered) return;
    remember(mangaId, null);
    setVisit({ mangaId, remembered: undefined });
  };

  if (own) return { src: own, onError: () => undefined };
  return { src: visit.remembered ?? cover ?? undefined, onError };
}

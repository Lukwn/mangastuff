import { useCallback, useEffect, useState } from 'react';
import { readFrontBanner, rememberFrontBanner } from '../../lib/front-banner';
import { ownCover } from '../../lib/own-cover';
import { type MediaArt } from './anilist-client';
import { useMangaArtState } from './manga-art';

/** The front page does not wait for AniList any longer than this. */
const ART_WAIT_MS = 2500;

/**
 * The wide illustration of the front page, or null to show the cover instead.
 * Undefined while it is not known yet. Once decided it does not change during the visit.
 */
export function useFrontBanner(manga: Parameters<typeof useMangaArtState>[0]): {
  banner: string | null | undefined;
  art: MediaArt | undefined;
  onError: () => void;
} {
  const { art, settled } = useMangaArtState(manga);
  // Whoever chose a cover wants to see it, as on the manga page.
  const own = ownCover(manga.meta) !== null;
  const [decided, setDecided] = useState<string | null | undefined>(() => {
    const remembered = readFrontBanner();
    return remembered?.mangaId === manga.id ? remembered.banner : undefined;
  });
  if (decided === undefined && settled) setDecided(art?.bannerImage ?? null);

  const waiting = decided === undefined && !own;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setDecided(null), ART_WAIT_MS);
    return () => clearTimeout(timer);
  }, [waiting]);

  // For the next visit. Without art (AniList failed or does not know it) nothing was learnt.
  useEffect(() => {
    if (own) rememberFrontBanner(null, null);
    else if (art) rememberFrontBanner(manga.id, art.bannerImage ?? null);
  }, [own, art, manga.id]);

  const onError = useCallback(() => setDecided(null), []);

  return { banner: own ? null : decided, art, onError };
}

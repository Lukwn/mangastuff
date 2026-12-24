import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ChapterListItemFragment } from '../../graphql/generated/graphql';
import { type FrontVolumes, readFrontPage, rememberFrontPage } from '../../lib/front-page';
import { ownCover } from '../../lib/own-cover';
import { useVolumes } from '../covers/volume-queries';
import { isVertical } from '../reader/tome-utils';
import { type MediaArt } from './anilist-client';
import { frontVolumes } from './front-volumes';
import { useMangaArtState } from './manga-art';

/** The front page does not wait for AniList or MangaDex any longer than this. */
const WAIT_MS = 2500;

export type Front =
  | { kind: 'banner'; url: string }
  /** The volumes are undefined until they are known. */
  | { kind: 'volumes'; volumes: FrontVolumes | undefined }
  | { kind: 'cover' };

type Decided = { kind: 'banner'; url: string } | { kind: 'volumes' } | { kind: 'cover' };

const COVER = { kind: 'cover' } as const;

type Subject = Parameters<typeof useMangaArtState>[0] & {
  genre: readonly string[];
  firstUnreadChapter?: { id: number } | null;
};

/**
 * What the wide front page shows: the illustration as a banner, the covers of the volumes around
 * the one being read, or the cover. Undefined while it is not known yet. Once decided it does not
 * change during the visit, unless its images fail.
 */
export function useFrontPage(
  manga: Subject,
  {
    chapters,
    failed: chaptersFailed,
    wide,
  }: { chapters: readonly ChapterListItemFragment[] | undefined; failed: boolean; wide: boolean },
): { front: Front | undefined; art: MediaArt | undefined; onError: () => void } {
  const { art, settled } = useMangaArtState(manga);
  // Whoever chose a cover wants to see it, as on the manga page.
  const own = ownCover(manga.meta) !== null;
  const vertical = isVertical(manga.genre);
  const [remembered] = useState(() => {
    const page = readFrontPage();
    return page?.mangaId === manga.id ? page : null;
  });
  const [decided, setDecided] = useState<Decided | undefined>(() => {
    if (!remembered) return undefined;
    if (remembered.banner !== null) return { kind: 'banner', url: remembered.banner };
    if (remembered.volumes === undefined) return undefined;
    return remembered.volumes ? { kind: 'volumes' } : COVER;
  });

  // Only where they can be shown, and never searching the AniList id just for this.
  const enabled = wide && !own && !vertical && art !== undefined && !art.bannerImage;
  const { volumes, loading, failed } = useVolumes(manga, enabled);
  const chapterId = manga.firstUnreadChapter?.id;
  const live = useMemo(
    () => (chapters && chapterId !== undefined ? frontVolumes(volumes, chapters, chapterId) : null),
    [volumes, chapters, chapterId],
  );

  if (decided === undefined && settled) {
    if (art?.bannerImage) setDecided({ kind: 'banner', url: art.bannerImage });
    else if (!art || vertical || (!chapters && chaptersFailed)) setDecided(COVER);
    else if (wide && chapters && !loading) setDecided(live ? { kind: 'volumes' } : COVER);
  }

  const [lapsed, setLapsed] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      setLapsed(true);
      setDecided((current) => current ?? COVER);
    }, WAIT_MS);
    return () => clearTimeout(timer);
  }, []);

  // For the next visit. Nothing is learnt when AniList or MangaDex fail.
  const known = chapters !== undefined && !loading && !failed;
  useEffect(() => {
    if (!wide) return;
    if (own) rememberFrontPage({ mangaId: null, banner: null, volumes: null });
    else if (art?.bannerImage) rememberFrontPage({ mangaId: manga.id, banner: art.bannerImage, volumes: null });
    else if (art && (vertical || known)) {
      rememberFrontPage({ mangaId: manga.id, banner: null, volumes: vertical ? null : live });
    }
  }, [wide, own, art, vertical, known, live, manga.id]);

  const onError = useCallback(() => setDecided(COVER), []);

  const before = remembered?.volumes;
  const usable = before && (before.chapterId === chapterId || lapsed) ? before : undefined;
  const front: Front | undefined = own
    ? COVER
    : decided?.kind === 'volumes'
      ? { kind: 'volumes', volumes: live ?? usable }
      : decided;

  return { front, art, onError };
}

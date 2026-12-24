// What the last front page showed: which of its layouts to draw must be known before AniList
// and MangaDex answer, or the page would change in front of the reader.

// The key is from when only the banner was remembered: it is already published.
const STORAGE_KEY = 'lector.front-banner';

export interface FrontVolumes {
  /** The chapter it was made for. */
  chapterId: number;
  current: string;
  covers: { volume: string; url: string }[];
}

export interface FrontPage {
  /** Null when only the layout is known: the manga has an own cover, shown whatever AniList has. */
  mangaId: number | null;
  /** Null when AniList has none. */
  banner: string | null;
  /** Null when it has none to show; missing when it is not known (what earlier versions wrote). */
  volumes?: FrontVolumes | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readVolumes(value: unknown): FrontVolumes | null | undefined {
  if (value === null) return null;
  if (!isRecord(value)) return undefined;
  const { chapterId, current, covers } = value;
  if (typeof chapterId !== 'number' || typeof current !== 'string' || !Array.isArray(covers)) return undefined;
  const valid = covers.every(
    (cover: unknown) => isRecord(cover) && typeof cover.volume === 'string' && typeof cover.url === 'string',
  );
  return valid ? { chapterId, current, covers: covers as FrontVolumes['covers'] } : undefined;
}

export function readFrontPage(): FrontPage | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (!isRecord(value)) return null;
    const { mangaId, banner } = value;
    if ((mangaId !== null && typeof mangaId !== 'number') || (banner !== null && typeof banner !== 'string')) return null;
    const volumes = readVolumes(value.volumes);
    return volumes === undefined ? { mangaId, banner } : { mangaId, banner, volumes };
  } catch {
    return null;
  }
}

export function rememberFrontPage(page: FrontPage): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(page));
  } catch {
    // Full or blocked storage: the next visit waits for AniList again.
  }
}

/** It tells what was being read: it leaves with the account. */
export function forgetFrontPage(): void {
  localStorage.removeItem(STORAGE_KEY);
}

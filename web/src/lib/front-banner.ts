// The banner of the last front page: which of its two layouts to draw must be known before
// AniList answers, or the page would change in front of the reader.

const STORAGE_KEY = 'lector.front-banner';

export interface FrontBanner {
  /** Null when only the layout is known: the manga has an own cover, shown whatever AniList has. */
  mangaId: number | null;
  /** Null when AniList has none. */
  banner: string | null;
}

export function readFrontBanner(): FrontBanner | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (typeof value !== 'object' || value === null) return null;
    const { mangaId, banner } = value as Record<string, unknown>;
    if ((mangaId !== null && typeof mangaId !== 'number') || (banner !== null && typeof banner !== 'string')) return null;
    return { mangaId, banner };
  } catch {
    return null;
  }
}

export function rememberFrontBanner(mangaId: number | null, banner: string | null): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ mangaId, banner }));
  } catch {
    // Full or blocked storage: the next visit waits for AniList again.
  }
}

/** It tells what was being read: it leaves with the account. */
export function forgetFrontBanner(): void {
  localStorage.removeItem(STORAGE_KEY);
}

// Android has the same in data/covers/OwnCover.kt: change both together.
/** Manga meta naming the uploaded cover this account uses instead of the source's ('' = none). */
export const OWN_COVER_META = 'lector.cover';

type Meta = readonly { key: string; value: string }[];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Id of the own cover, or '' without one. */
export function ownCoverId(meta: Meta): string {
  const value = meta.find((item) => item.key === OWN_COVER_META)?.value ?? '';
  return UUID.test(value) ? value : '';
}

export function ownCover(meta: Meta): string | null {
  const id = ownCoverId(meta);
  return id ? `/api/clips/covers/${id}` : null;
}

/** The cover this account sees for a manga. */
export function coverOf(manga: { thumbnailUrl?: string | null; meta: Meta }): string | null {
  return ownCover(manga.meta) ?? manga.thumbnailUrl ?? null;
}

import { type LibraryManga, lastReadAt, normalizeForSearch } from '../library/library-utils';
import { isGathering } from '../manga/chapter-batch';
import type { DiscoverMedia } from './anilist-client';
import { ANILIST_ID_META, type LibraryEntry, decodeAniListId } from './recommender';

const CANONICAL_GENRES = [
  'Action',
  'Adventure',
  'Comedy',
  'Drama',
  'Ecchi',
  'Fantasy',
  'Horror',
  'Mahou Shoujo',
  'Mecha',
  'Music',
  'Mystery',
  'Psychological',
  'Romance',
  'Sci-Fi',
  'Slice of Life',
  'Sports',
  'Supernatural',
  'Thriller',
] as const;

/** Curated genres offered as filter pills in Descubrir. */
export const DISCOVER_GENRES: readonly string[] = [
  'Action',
  'Adventure',
  'Fantasy',
  'Romance',
  'Comedy',
  'Drama',
  'Mystery',
  'Psychological',
  'Sci-Fi',
  'Supernatural',
  'Horror',
  'Thriller',
  'Sports',
  'Slice of Life',
  'Mecha',
];

const GENRE_BY_NORMALIZED = new Map<string, string>([
  ...CANONICAL_GENRES.map((genre) => [normalizeForSearch(genre), genre] as const),
  ['accion', 'Action'],
  ['aventura', 'Adventure'],
  ['comedia', 'Comedy'],
  ['fantasia', 'Fantasy'],
  ['misterio', 'Mystery'],
  ['psicologico', 'Psychological'],
  ['ciencia ficcion', 'Sci-Fi'],
  ['sci fi', 'Sci-Fi'],
  ['deportes', 'Sports'],
  ['sobrenatural', 'Supernatural'],
  ['terror', 'Horror'],
  ['recuentos de la vida', 'Slice of Life'],
  ['vida cotidiana', 'Slice of Life'],
  ['suspense', 'Thriller'],
  ['thriller', 'Thriller'],
  ['musica', 'Music'],
  ['romance', 'Romance'],
  ['drama', 'Drama'],
]);

const GENRE_LABELS: Record<string, string> = {
  Action: 'Acción',
  Adventure: 'Aventura',
  Comedy: 'Comedia',
  Drama: 'Drama',
  Ecchi: 'Ecchi',
  Fantasy: 'Fantasía',
  Horror: 'Terror',
  'Mahou Shoujo': 'Mahou Shoujo',
  Mecha: 'Mecha',
  Music: 'Música',
  Mystery: 'Misterio',
  Psychological: 'Psicológico',
  Romance: 'Romance',
  'Sci-Fi': 'Ciencia ficción',
  'Slice of Life': 'Recuentos de la vida',
  Sports: 'Deportes',
  Supernatural: 'Sobrenatural',
  Thriller: 'Suspense',
};

/** AniList tags offered as «Temas» in Descubrir, with their Spanish label. */
export const DISCOVER_TAGS: readonly { tag: string; label: string }[] = [
  { tag: 'Isekai', label: 'Isekai' },
  { tag: 'Reincarnation', label: 'Reencarnación' },
  { tag: 'Age Regression', label: 'Regresión' },
  { tag: 'Time Loop', label: 'Bucle temporal' },
  { tag: 'Time Manipulation', label: 'Viajes en el tiempo' },
  { tag: 'Dungeon', label: 'Mazmorras' },
  { tag: 'Video Games', label: 'Videojuegos' },
  { tag: 'Virtual World', label: 'Mundo virtual' },
  { tag: 'Cultivation', label: 'Cultivación' },
  { tag: 'Wuxia', label: 'Wuxia' },
  { tag: 'Martial Arts', label: 'Artes marciales' },
  { tag: 'Swordplay', label: 'Espadas' },
  { tag: 'Magic', label: 'Magia' },
  { tag: 'Super Power', label: 'Superpoderes' },
  { tag: 'Necromancy', label: 'Nigromancia' },
  { tag: 'Demons', label: 'Demonios' },
  { tag: 'Vampire', label: 'Vampiros' },
  { tag: 'Zombie', label: 'Zombis' },
  { tag: 'Survival', label: 'Supervivencia' },
  { tag: 'Death Game', label: 'Juego mortal' },
  { tag: 'Post-Apocalyptic', label: 'Postapocalíptico' },
  { tag: 'Revenge', label: 'Venganza' },
  { tag: 'Kingdom Management', label: 'Gestión de reinos' },
  { tag: 'Villainess', label: 'Villana' },
  { tag: 'School', label: 'Escolar' },
  { tag: 'Gore', label: 'Gore' },
];

export function genreLabel(genre: string): string {
  return GENRE_LABELS[genre] ?? genre;
}

/** Extracts the most frequent canonical AniList genres from the user's library. */
export function topLibraryGenres(mangas: readonly LibraryManga[], limit = 3): string[] {
  const counts = new Map<string, number>();
  for (const manga of mangas) {
    const seen = new Set<string>();
    for (const rawGenre of manga.genre) {
      const canonical = GENRE_BY_NORMALIZED.get(normalizeForSearch(rawGenre));
      if (!canonical || seen.has(canonical)) continue;
      seen.add(canonical);
      counts.set(canonical, (counts.get(canonical) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0])))
    .slice(0, limit)
    .map(([genre]) => genre);
}

const toNumber = (value: string | null | undefined) => (value ? Number(value) : 0);

/** Library mangas with reading progress and unread chapters, most recently read first. */
export function continueReadingMangas(mangas: readonly LibraryManga[], limit = 12): LibraryManga[] {
  return mangas
    .filter((manga) => lastReadAt(manga) > 0 && manga.firstUnreadChapter != null && !isGathering(manga))
    .sort((a, b) => lastReadAt(b) - lastReadAt(a))
    .slice(0, limit);
}

/** Library mangas with unread chapters, sorted by most recent chapter upload. */
export function recentLibraryUpdates(mangas: readonly LibraryManga[], limit = 12): LibraryManga[] {
  return mangas
    .filter(
      (manga) => manga.unreadCount > 0 && toNumber(manga.latestUploadedChapter?.uploadDate) > 0 && !isGathering(manga),
    )
    .sort((a, b) => toNumber(b.latestUploadedChapter?.uploadDate) - toNumber(a.latestUploadedChapter?.uploadDate))
    .slice(0, limit);
}

/** AniList id stored in the manga's metadata: null if it is not there, undefined if never searched. */
export function storedAniListId(
  meta: readonly { key: string; value: string }[],
  nowSeconds = Date.now() / 1000,
): number | null | undefined {
  return decodeAniListId(meta.find((item) => item.key === ANILIST_ID_META)?.value, nowSeconds);
}

export function toLibraryEntry(manga: LibraryManga): LibraryEntry {
  return {
    id: manga.id,
    title: manga.title,
    inLibraryAt: toNumber(manga.inLibraryAt),
    lastReadAt: lastReadAt(manga),
    lastChapterNumber: manga.latestReadChapter?.chapterNumber ?? -1,
  };
}

// Same map for titles and AniList ids; a normalized title never starts with this.
const mediaKey = (mediaId: number) => `\u0000${mediaId}`;

/** Finds library mangas by title and, for the ones already matched, by AniList id. */
export function buildLibraryIndex(mangas: readonly LibraryManga[]): Map<string, LibraryManga> {
  const index = new Map<string, LibraryManga>();
  for (const manga of mangas) {
    const key = normalizeForSearch(manga.title);
    if (key && !index.has(key)) {
      index.set(key, manga);
    }
    const mediaId = storedAniListId(manga.meta);
    if (mediaId) index.set(mediaKey(mediaId), manga);
  }
  return index;
}

export function findInLibrary(
  media: DiscoverMedia,
  libraryIndex: ReadonlyMap<string, LibraryManga>,
): LibraryManga | undefined {
  const matched = libraryIndex.get(mediaKey(media.id));
  if (matched) return matched;
  const candidates = [media.title.english, media.title.romaji, media.title.native, ...media.synonyms];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const match = libraryIndex.get(normalizeForSearch(candidate));
    if (match) return match;
  }
  return undefined;
}

export function preferredTitle(media: DiscoverMedia): string {
  return media.title.english || media.title.romaji || media.title.native || 'Sin título';
}

/** Deduplicated search titles for extensions: English, Romaji and up to 3 Latin synonyms. */
export function searchTitles(media: DiscoverMedia): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  const push = (value: string | null | undefined) => {
    const trimmed = value?.trim();
    if (!trimmed) return;
    const key = normalizeForSearch(trimmed);
    if (!key || seen.has(key)) return;
    seen.add(key);
    result.push(trimmed);
  };

  push(media.title.english);
  push(media.title.romaji);

  let addedSynonyms = 0;
  for (const synonym of media.synonyms) {
    if (addedSynonyms >= 3) break;
    if (!/[A-Za-z]/.test(synonym)) continue;
    const before = result.length;
    push(synonym);
    if (result.length > before) addedSynonyms += 1;
  }

  if (result.length === 0) push(media.title.native);
  return result;
}

const HTML_ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
  '&ndash;': '–',
  '&mdash;': '—',
  '&hellip;': '…',
};

/** Converts AniList description markup into clean plain text with line breaks. */
export function cleanDescription(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&[a-zA-Z0-9#]+;/g, (entity) => HTML_ENTITIES[entity] ?? entity)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** YYYYMMDD integer representing `monthsBack` months ago (for AniList `startDate_greater`). */
export function recentStartDateInt(now = new Date(), monthsBack = 18): number {
  const date = new Date(now.getFullYear(), now.getMonth() - monthsBack, 1);
  return date.getFullYear() * 10_000 + (date.getMonth() + 1) * 100 + 1;
}

export function originLabel(country: string | null | undefined): string | null {
  switch (country) {
    case 'JP':
      return 'Manga';
    case 'KR':
      return 'Manhwa';
    case 'CN':
      return 'Manhua';
    case 'TW':
      return 'Manhua';
    default:
      return null;
  }
}

export function mediaStatusLabel(status: string | null | undefined): string | null {
  switch (status) {
    case 'RELEASING':
      return 'En publicación';
    case 'FINISHED':
      return 'Finalizado';
    case 'HIATUS':
      return 'En pausa';
    case 'CANCELLED':
      return 'Cancelado';
    case 'NOT_YET_RELEASED':
      return 'Próximamente';
    default:
      return null;
  }
}

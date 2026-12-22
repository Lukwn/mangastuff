import { type LibraryManga, normalizeForSearch } from '../library/library-utils';

const MAX_RESULTS = 12;
/** Without a query: what was read last. */
const MAX_RECENT = 6;

/** Library mangas with the query in their title, the ones that start with it first. */
export function searchLibrary(mangas: readonly LibraryManga[], query: string): LibraryManga[] {
  const lastRead = (manga: LibraryManga) => Number(manga.latestReadChapter?.lastReadAt ?? 0);
  const byLastRead = [...mangas].sort((a, b) => lastRead(b) - lastRead(a));
  const target = normalizeForSearch(query);
  if (!target) return byLastRead.filter((manga) => lastRead(manga) > 0).slice(0, MAX_RECENT);

  // 0: starts the title, 1: starts a word, 2: anywhere.
  const rank = (title: string) => {
    const at = title.indexOf(target);
    if (at < 0) return -1;
    if (at === 0) return 0;
    return /[\p{L}\p{N}]/u.test(title[at - 1]!) ? 2 : 1;
  };
  return byLastRead
    .map((manga) => ({ manga, rank: rank(normalizeForSearch(manga.title)) }))
    .filter((item) => item.rank >= 0)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, MAX_RESULTS)
    .map((item) => item.manga);
}

/** The title in three parts, the middle one being what matched. */
export function splitMatch(title: string, query: string): [before: string, match: string, after: string] {
  const target = normalizeForSearch(query);
  if (!target) return [title, '', ''];
  // Letter by letter: removing accents can change the length of the text.
  const letters = [...title.normalize('NFC')];
  const plain = letters.map((letter) => letter.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase());
  for (let start = 0; start < letters.length; start++) {
    let end = start;
    let text = '';
    while (end < letters.length && text.length < target.length) text += plain[end++];
    if (text === target) return [letters.slice(0, start).join(''), letters.slice(start, end).join(''), letters.slice(end).join('')];
  }
  return [title, '', ''];
}

import type { BookmarksQuery } from '../../graphql/generated/graphql';
import { chapterNumber, chapterTitle } from '../manga/chapter-label';

// Android has the same in `Bookmarks.kt`: change both.

export type Bookmark = BookmarksQuery['chapters']['nodes'][number];

export interface BookmarkGroup {
  manga: Bookmark['manga'];
  chapters: Bookmark[];
}

/** By manga, the one read last first; inside, the highest number first. */
export function groupBookmarks(bookmarks: readonly Bookmark[]): BookmarkGroup[] {
  const groups = new Map<number, BookmarkGroup>();
  for (const chapter of bookmarks) {
    const group = groups.get(chapter.manga.id) ?? { manga: chapter.manga, chapters: [] };
    groups.set(chapter.manga.id, group);
    group.chapters.push(chapter);
  }
  const lastRead = ({ chapters }: BookmarkGroup) => Math.max(...chapters.map((chapter) => Number(chapter.lastReadAt)));
  for (const { chapters } of groups.values()) {
    chapters.sort((a, b) => b.chapterNumber - a.chapterNumber || b.id - a.id);
  }
  return [...groups.values()].sort((a, b) => lastRead(b) - lastRead(a) || a.manga.title.localeCompare(b.manga.title, 'es'));
}

/** What the row prints: a big number (none if the source gives none) and what its name adds. */
export function bookmarkLabel(chapter: Bookmark): { number: string | null; title: string } {
  const number = chapterNumber(chapter);
  return { number, title: number === null ? chapter.name : chapterTitle(chapter) };
}

const sameYear = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long' });
const otherYear = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });

export function bookmarkStatus(chapter: Bookmark, now: Date): string {
  if (chapter.isRead) {
    const seconds = Number(chapter.lastReadAt);
    if (!(seconds > 0)) return 'Leído';
    const date = new Date(seconds * 1000);
    const format = date.getFullYear() === now.getFullYear() ? sameYear : otherYear;
    return `Leído el ${format.format(date)}`;
  }
  if (chapter.lastPageRead > 0) {
    const page = chapter.lastPageRead + 1;
    return chapter.pageCount > 0 ? `Página ${page} de ${chapter.pageCount}` : `Página ${page}`;
  }
  return 'Sin leer';
}

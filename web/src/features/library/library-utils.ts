import type { CategoriesQuery, LibraryMangasQuery } from '../../graphql/generated/graphql';
import { coverOf } from '../../lib/own-cover';

export type LibraryManga = LibraryMangasQuery['mangas']['nodes'][number];
export type LibraryCategory = CategoriesQuery['categories']['nodes'][number];

/** Suwayomi's default category: holds every library manga without a category. */
export const DEFAULT_CATEGORY_ID = 0;

export type LibrarySortBy = 'title' | 'lastRead' | 'latestUpload' | 'dateAdded' | 'unread';

export interface LibraryTab {
  id: number;
  name: string;
  count: number;
}

export interface LibraryView {
  categoryId: number;
  search: string;
  unreadOnly: boolean;
  sortBy: LibrarySortBy;
  descending: boolean;
}

export function categoryIdsOf(manga: LibraryManga): number[] {
  const ids = manga.categories.nodes.map((category) => category.id);
  return ids.length > 0 ? ids : [DEFAULT_CATEGORY_ID];
}

/**
 * Category tabs in their configured order, with manga counts. The default category is
 * hidden when empty, unless it is the only one (as in Mihon).
 */
export function buildTabs(categories: readonly LibraryCategory[], mangas: readonly LibraryManga[]): LibraryTab[] {
  const counts = new Map<number, number>();
  for (const manga of mangas) {
    for (const id of categoryIdsOf(manga)) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const ordered = [...categories].sort((a, b) => a.order - b.order);
  const tabs = ordered.map((category) => ({
    id: category.id,
    name: category.name,
    count: counts.get(category.id) ?? 0,
  }));
  const visible = tabs.filter((tab) => tab.id !== DEFAULT_CATEGORY_ID || tab.count > 0);
  return visible.length > 0 ? visible : tabs.slice(0, 1);
}

/** Lowercase without accents, so "aventura" finds "Aventura" and "accion" finds "Acción". */
export function normalizeForSearch(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

/** True when another category already has the same name (ignoring case and accents). */
export function hasCategoryName(
  categories: readonly LibraryCategory[],
  name: string,
  excludeId?: number,
): boolean {
  const target = normalizeForSearch(name);
  if (target === '') return false;
  return categories.some(
    (category) => category.id !== excludeId && normalizeForSearch(category.name) === target,
  );
}

const timestamp = (value: string | null | undefined) => (value ? Number(value) : 0);

/**
 * When something of the manga was read last, in seconds; 0 if never. `latestReadChapter` only looks
 * at finished chapters, so a manga halfway through its first one would seem never read.
 */
export const lastReadAt = (manga: LibraryManga) => timestamp(manga.lastReadChapter?.lastReadAt);

/**
 * Cover that dresses the pages without an illustration of their own: of the manga read last or, with
 * nothing read, of the one added last.
 */
export function pageCover(mangas: readonly LibraryManga[] = []): string | null {
  const [first] = mangas
    .filter((manga) => coverOf(manga) !== null)
    .sort((a, b) => lastReadAt(b) - lastReadAt(a) || timestamp(b.inLibraryAt) - timestamp(a.inLibraryAt));
  return first ? coverOf(first) : null;
}

const SORT_KEYS: Record<LibrarySortBy, (manga: LibraryManga) => number | string> = {
  title: (manga) => normalizeForSearch(manga.title),
  lastRead: lastReadAt,
  latestUpload: (manga) => timestamp(manga.latestUploadedChapter?.uploadDate),
  dateAdded: (manga) => timestamp(manga.inLibraryAt),
  unread: (manga) => manga.unreadCount,
};

/** Natural direction of each sort: A→Z, but most recent / most unread first. */
export const SORT_DEFAULT_DESCENDING: Record<LibrarySortBy, boolean> = {
  title: false,
  lastRead: true,
  latestUpload: true,
  dateAdded: true,
  unread: true,
};

/** Mangas of one category, filtered and sorted (ties broken by title). */
export function selectMangas(mangas: readonly LibraryManga[], view: LibraryView): LibraryManga[] {
  const query = normalizeForSearch(view.search);
  const key = SORT_KEYS[view.sortBy];
  const direction = view.descending ? -1 : 1;
  return mangas
    .filter((manga) => categoryIdsOf(manga).includes(view.categoryId))
    .filter((manga) => !view.unreadOnly || manga.unreadCount > 0)
    .filter((manga) => query === '' || normalizeForSearch(manga.title).includes(query))
    .map((manga) => ({ manga, key: key(manga), title: normalizeForSearch(manga.title) }))
    .sort((a, b) => {
      if (a.key !== b.key) return (a.key < b.key ? -1 : 1) * direction;
      return a.title.localeCompare(b.title);
    })
    .map(({ manga }) => manga);
}

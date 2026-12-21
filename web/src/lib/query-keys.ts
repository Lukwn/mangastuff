// Central query keys. Roots are distinct on purpose: invalidating chapter metadata
// must never refetch page lists (that would re-scrape the source).
export const queryKeys = {
  aboutServer: ['aboutServer'] as const,
  categories: ['categories'] as const,
  libraryMangas: ['libraryMangas'] as const,
  manga: (mangaId: number) => ['manga', mangaId] as const,
  sources: ['sources'] as const,
  extensions: ['extensions'] as const,
  extensionStores: ['extensionStores'] as const,
  /** Root of a source's catalog pages (popular / latest / search), all page lists. */
  sourceMangaRoot: ['sourceManga'] as const,
  sourceManga: (sourceId: string, type: string, query: string) => ['sourceManga', sourceId, type, query] as const,
  chapter: (chapterId: number) => ['chapter', chapterId] as const,
  chapterPages: (chapterId: number) => ['chapterPages', chapterId] as const,
  mangaChapters: (mangaId: number) => ['mangaChapters', mangaId] as const,
};

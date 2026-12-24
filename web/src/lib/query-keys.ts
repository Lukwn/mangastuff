// Central query keys. Roots are distinct on purpose: invalidating chapter metadata
// must never refetch page lists (that would re-scrape the source).
export const queryKeys = {
  aboutServer: ['aboutServer'] as const,
  currentUser: ['currentUser'] as const,
  users: ['users'] as const,
  userCodes: ['userCodes'] as const,
  categories: ['categories'] as const,
  libraryMangas: ['libraryMangas'] as const,
  /** Under `libraryMangas`, so that saving progress refreshes them too. */
  issueChaptersRoot: ['libraryMangas', 'issue'] as const,
  /** The last issue of «El número de la semana» that was opened. */
  issueRecord: ['issueRecord'] as const,
  /** Done once an issue has had the server look in series with something unread. */
  issueSearch: ['issueSearch'] as const,
  libraryUpdateStatus: ['libraryUpdateStatus'] as const,
  downloadStatus: ['downloadStatus'] as const,
  /** Which series the server skips when updating. */
  updateSettings: ['userUpdateSettings'] as const,
  downloadSettings: ['downloadSettings'] as const,
  discoverHome: (origin: string, genresKey: string) => ['discoverHome', origin, genresKey] as const,
  discoverBrowse: (origin: string, genresKey: string, tagsKey: string, status: string, sort: string) =>
    ['discoverBrowse', origin, genresKey, tagsKey, status, sort] as const,
  /** Recommendations and relations of a manga, by its AniList id. */
  mediaConnections: (mediaId: number) => ['mediaConnections', mediaId] as const,
  cast: (mediaId: number) => ['cast', mediaId] as const,
  mediaArt: (mediaId: number) => ['mediaArt', mediaId] as const,
  /** Recommendations computed from the mangas that weigh most (`seedsKey`). */
  personalRecommendations: (seedsKey: string) => ['personalRecommendations', seedsKey] as const,
  aniListId: (mangaId: number) => ['aniListId', mangaId] as const,
  /** Who made a manga, by its AniList id. */
  mangaStaff: (mediaId: number) => ['mangaStaff', mediaId] as const,
  staff: (staffId: number) => ['staff', staffId] as const,
  hiddenMedia: ['hiddenMedia'] as const,
  /** Root of cached manga details, for invalidating after bulk/library changes. */
  mangaRoot: ['manga'] as const,
  manga: (mangaId: number) => ['manga', mangaId] as const,
  /** Chapters read, the last one first. */
  readingHistory: ['readingHistory'] as const,
  /** Under `readingHistory`, so that saving progress refreshes it too. */
  readingMonth: (month: string) => ['readingHistory', 'month', month] as const,
  clips: ['clips'] as const,
  /** Covers of the volumes of a manga, found by its AniList id and titles. */
  volumes: (anilistId: number, titles: readonly string[]) => ['volumes', anilistId, ...titles] as const,
  /** All bookmarked chapters, whatever their manga. */
  bookmarks: ['bookmarks'] as const,
  trackers: ['trackers'] as const,
  trackRecord: (recordId: number) => ['trackRecord', recordId] as const,
  trackerSearch: (trackerId: number, query: string) => ['trackerSearch', trackerId, query] as const,
  sources: ['sources'] as const,
  sourceFilters: (sourceId: string) => ['sourceFilters', sourceId] as const,
  extensions: ['extensions'] as const,
  extensionStores: ['extensionStores'] as const,
  /** Root of a source's catalog pages (popular / latest / search), all page lists. */
  sourceMangaRoot: ['sourceManga'] as const,
  sourceManga: (sourceId: string, type: string, query: string, filtersKey = '') =>
    ['sourceManga', sourceId, type, query, filtersKey] as const,
  chapter: (chapterId: number) => ['chapter', chapterId] as const,
  chapterPages: (chapterId: number) => ['chapterPages', chapterId] as const,
  /** Root of cached chapter lists (never includes `chapterPages`). */
  mangaChaptersRoot: ['mangaChapters'] as const,
  mangaChapters: (mangaId: number) => ['mangaChapters', mangaId] as const,
};

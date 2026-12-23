import { lastSunday } from './weekly-issue';

const now = new Date();
export const fresh = String(Math.floor(now.getTime() / 1000));

export const libraryManga = (id: number, title: string) => ({
  id,
  title,
  thumbnailUrl: `/thumbnail/${id}`,
  inLibrary: true,
  unreadCount: 1,
  meta: [],
  latestReadChapter: { chapterNumber: 100 - id, sourceOrder: 10 },
  lastReadChapter: { lastReadAt: '1700000000', scanlator: null },
});

export const issueChapter = (id: number, mangaId: number, order: number, isRead = false) => ({
  id,
  mangaId,
  name: `Chapter ${order}`,
  chapterNumber: order,
  sourceOrder: order,
  scanlator: null,
  uploadDate: '0',
  isRead,
  isBookmarked: false,
  isDownloaded: false,
  lastPageRead: 0,
  lastReadAt: '0',
  pageCount: 1,
  fetchedAt: fresh,
});

export const savedRecord = (series: { manga: number; chapters: number[] }[]) =>
  JSON.stringify({ number: 4, openedAt: Math.floor(lastSunday(now).getTime() / 1000) + 1, series, leads: [] });

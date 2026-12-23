import { createBrowserRouter } from 'react-router';
import { BrowsePage } from '../features/browse/browse-page';
import { ClipsPage } from '../features/clips/clips-page';
import { GlobalSearchPage } from '../features/browse/global-search-page';
import { SourcePage } from '../features/browse/source-page';
import { DownloadsPage } from '../features/downloads/downloads-page';
import { ExtensionsPage } from '../features/extensions/extensions-page';
import { HistoryPage } from '../features/history/history-page';
import { HomePage } from '../features/home/home-page';
import { LibraryPage } from '../features/library/library-page';
import { MangaPage } from '../features/manga/manga-page';
import { TrackerCallbackPage } from '../features/tracking/tracker-callback-page';
import { TrackersPage } from '../features/tracking/trackers-page';
import { OAUTH_CALLBACK_PATH } from '../features/tracking/tracking-utils';
import { UsersPage } from '../features/users/users-page';
import { AppLayout } from './app-layout';
import { NotFoundPage } from './not-found-page';
import { RouteError } from './route-error';

export const router = createBrowserRouter([
  {
    path: '/',
    Component: AppLayout,
    ErrorBoundary: RouteError,
    children: [
      { index: true, Component: HomePage },
      { path: 'library', Component: LibraryPage },
      { path: 'browse', Component: BrowsePage },
      { path: 'browse/search', Component: GlobalSearchPage },
      { path: 'browse/source/:sourceId', Component: SourcePage },
      { path: 'extensions', Component: ExtensionsPage },
      { path: 'downloads', Component: DownloadsPage },
      { path: 'manga/:mangaId', Component: MangaPage },
      {
        path: 'manga/:mangaId/autor',
        lazy: async () => {
          const { AuthorPage } = await import('../features/author/author-page');
          return { Component: AuthorPage };
        },
      },
      { path: 'clips', Component: ClipsPage },
      { path: 'history', Component: HistoryPage },
      { path: 'tracking', Component: TrackersPage },
      { path: 'users', Component: UsersPage },
      { path: OAUTH_CALLBACK_PATH, Component: TrackerCallbackPage },
      { path: '*', Component: NotFoundPage },
    ],
  },
  {
    path: '/manga/:mangaId/portada',
    ErrorBoundary: RouteError,
    lazy: async () => {
      const { CoverPage } = await import('../features/covers/cover-page');
      return { Component: CoverPage };
    },
  },
  {
    path: '/manga/:mangaId/fin',
    ErrorBoundary: RouteError,
    lazy: async () => {
      const { EndingPage } = await import('../features/ending/ending-page');
      return { Component: EndingPage };
    },
  },
  {
    path: '/numero',
    ErrorBoundary: RouteError,
    lazy: async () => {
      const { IssuePage } = await import('../features/issue/issue-page');
      return { Component: IssuePage };
    },
  },
  {
    path: '/numero/fin',
    ErrorBoundary: RouteError,
    lazy: async () => {
      const { ClosingPage } = await import('../features/issue/closing-page');
      return { Component: ClosingPage };
    },
  },
  {
    path: '/numero/:mangaId',
    ErrorBoundary: RouteError,
    lazy: async () => {
      const { TitlePage } = await import('../features/issue/title-page');
      return { Component: TitlePage };
    },
  },
  {
    // Full-screen, outside the app chrome, and in its own chunk.
    path: '/manga/:mangaId/chapter/:chapterId',
    ErrorBoundary: RouteError,
    lazy: async () => {
      const { ReaderPage } = await import('../features/reader/reader-page');
      return { Component: ReaderPage };
    },
  },
]);

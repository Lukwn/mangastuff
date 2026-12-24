import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { RouterProvider, createMemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FetchChapterPagesDocument,
  GlobalMetasDocument,
  IssueChaptersDocument,
  LibraryMangasDocument,
  SetGlobalMetaDocument,
  SetUserUpdateSettingsDocument,
  UserUpdateSettingsDocument,
} from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { ClosingPage } from './closing-page';
import { IssuePage } from './issue-page';
import { issueChapter, libraryManga, savedRecord } from './test-fixtures';
import { TitlePage } from './title-page';

vi.mock('../../lib/graphql-client', () => ({ execute: vi.fn() }));

const mangas = [libraryManga(1, 'First'), libraryManga(2, 'Second')];
let chapters = [issueChapter(101, 1, 11), issueChapter(201, 2, 21)];
let record: string | undefined;
let excluded = false;
let lockedSettings = false;

const callsOf = (wanted: unknown) => vi.mocked(execute).mock.calls.filter(([document]) => (document as unknown) === wanted);
const writes = () => callsOf(SetGlobalMetaDocument);

function Reader() {
  const { pathname, state } = useLocation();
  return (
    <p>
      reader {pathname} {JSON.stringify(state)}
    </p>
  );
}

function renderAt(path: string) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>home</p> },
      { path: '/numero', element: <IssuePage /> },
      { path: '/numero/fin', element: <ClosingPage /> },
      { path: '/numero/:mangaId', element: <TitlePage /> },
      { path: '/manga/:mangaId/chapter/:chapterId', element: <Reader /> },
    ],
    { initialEntries: [path] },
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <StrictMode>
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  );
  return router;
}

beforeEach(() => {
  chapters = [issueChapter(101, 1, 11), issueChapter(201, 2, 21)];
  record = undefined;
  excluded = false;
  lockedSettings = false;
  vi.mocked(execute).mockReset();
  vi.mocked(execute).mockImplementation(async (document) => {
    if ((document as unknown) === LibraryMangasDocument) return { mangas: { nodes: mangas } } as never;
    if ((document as unknown) === IssueChaptersDocument) return { chapters: { nodes: chapters } } as never;
    if ((document as unknown) === FetchChapterPagesDocument) return { fetchChapterPages: { pages: ['/1'] } } as never;
    if ((document as unknown) === GlobalMetasDocument) {
      return { metas: { nodes: record ? [{ key: 'lector.issue', value: record }] : [] } } as never;
    }
    const userSettings = { excludeUnreadChapters: excluded, excludeNotStarted: true };
    if ((document as unknown) === UserUpdateSettingsDocument) return { userSettings } as never;
    if ((document as unknown) === SetUserUpdateSettingsDocument) {
      if (lockedSettings) throw new Error('locked');
      return { setUserSettings: { userSettings: { ...userSettings, excludeUnreadChapters: false } } } as never;
    }
    return {} as never;
  });
});
afterEach(cleanup);

describe('IssuePage', () => {
  it('shows the contents and writes the issue down once', async () => {
    renderAt('/numero');
    expect(await screen.findByRole('link', { name: 'Empezar' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /11\s*First/ }).getAttribute('href')).toBe('/numero/1');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(JSON.parse((writes()[0]![1] as { value: string }).value)).toMatchObject({
      number: 1,
      series: [
        { manga: 1, chapters: [101] },
        { manga: 2, chapters: [201] },
      ],
    });
  });

  it('does not write again an issue already opened', async () => {
    record = savedRecord([
      { manga: 1, chapters: [101] },
      { manga: 2, chapters: [201] },
    ]);
    chapters = [issueChapter(101, 1, 11, true), issueChapter(201, 2, 21)];
    renderAt('/numero');
    expect((await screen.findByRole('link', { name: 'Seguir' })).getAttribute('href')).toBe('/numero/2');
    expect(screen.getByText('Leído')).toBeTruthy();
    expect(writes()).toHaveLength(0);
  });

  it('says when there is no issue', async () => {
    chapters = [];
    excluded = true;
    renderAt('/numero');
    expect(await screen.findByText('Todavía no hay número')).toBeTruthy();
    expect(writes()).toHaveLength(0);
    expect(callsOf(UserUpdateSettingsDocument)).toHaveLength(0);
  });

  it('has the server look in series with something unread, once', async () => {
    excluded = true;
    const router = renderAt('/numero');
    await waitFor(() => expect(callsOf(SetUserUpdateSettingsDocument)).toHaveLength(1));
    expect(callsOf(SetUserUpdateSettingsDocument)[0]![1]).toEqual({ userSettings: { excludeUnreadChapters: false } });
    await router.navigate('/');
    await screen.findByText('home');
    await router.navigate('/numero');
    await screen.findByRole('link', { name: 'Empezar' });
    expect(callsOf(UserUpdateSettingsDocument)).toHaveLength(1);
    expect(callsOf(SetUserUpdateSettingsDocument)).toHaveLength(1);
  });

  it('does the same for an issue already opened, and leaves the setting that is off', async () => {
    record = savedRecord([{ manga: 1, chapters: [101] }]);
    renderAt('/numero');
    await waitFor(() => expect(callsOf(UserUpdateSettingsDocument)).toHaveLength(1));
    expect(callsOf(SetUserUpdateSettingsDocument)).toHaveLength(0);
  });

  it('shows the issue if the setting cannot be changed', async () => {
    excluded = true;
    lockedSettings = true;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    renderAt('/numero');
    await waitFor(() => expect(warn).toHaveBeenCalled());
    expect(screen.getByRole('link', { name: 'Empezar' })).toBeTruthy();
    await waitFor(() => expect(writes()).toHaveLength(1));
    warn.mockRestore();
  });
});

describe('TitlePage', () => {
  it('opens the chapter in place of itself', async () => {
    record = savedRecord([{ manga: 1, chapters: [101] }]);
    renderAt('/numero/1');
    await screen.findByRole('button', { name: 'Leer First' });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(await screen.findByText('reader /manga/1/chapter/101 {"issue":true}')).toBeTruthy();
  });

  it('goes to the issue for a series that is not in it', async () => {
    record = savedRecord([{ manga: 1, chapters: [101] }]);
    const router = renderAt('/numero/9');
    await waitFor(() => expect(router.state.location.pathname).toBe('/numero'));
  });
});

describe('ClosingPage', () => {
  beforeEach(() => {
    record = savedRecord([
      { manga: 1, chapters: [101] },
      { manga: 2, chapters: [201] },
    ]);
  });

  it('says what was in the issue and what was skipped', async () => {
    chapters = [issueChapter(101, 1, 11, true), issueChapter(201, 2, 21)];
    renderAt('/numero/fin');
    expect(await screen.findByText(/2 capítulos y 2 páginas\. El próximo número sale el domingo/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Te falta 1 serie' })).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Cerrar la revista' }));
    expect(await screen.findByText('home')).toBeTruthy();
  });

  it('has nothing left to say when all is read', async () => {
    chapters = [issueChapter(101, 1, 11, true), issueChapter(201, 2, 21, true)];
    renderAt('/numero/fin');
    await screen.findByRole('link', { name: 'Cerrar la revista' });
    expect(screen.queryByRole('link', { name: /Te falta/ })).toBeNull();
  });
});

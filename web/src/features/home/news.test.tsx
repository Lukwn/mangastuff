import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import type { LibraryManga } from '../library/library-utils';
import type { LibraryIssue } from '../issue/issue-queries';
import { issueChapter, libraryManga } from '../issue/test-fixtures';
import { News } from './news';

const manga = {
  id: 1,
  title: 'Gathered',
  thumbnailUrl: null,
  meta: [{ key: 'lector.batch', value: '5' }],
  unreadCount: 6,
  latestUploadedChapter: { uploadDate: String(Date.now()), chapterNumber: 12 },
} as unknown as LibraryManga;

const series = (id: number, title: string, isRead: boolean) => ({
  manga: libraryManga(id, title),
  chapters: [issueChapter(id * 100, id, id, isRead)],
});
const issue = {
  number: 3,
  date: new Date(2026, 11, 20),
  series: [series(1, 'First', true), series(2, 'Second', false)],
  record: null,
} as unknown as LibraryIssue;

const renderWith = (status: 'new' | 'reading') =>
  render(
    <MemoryRouter>
      <News mangas={[manga]} issue={{ status, issue }} />
    </MemoryRouter>,
  );

describe('News', () => {
  afterEach(cleanup);

  it('says how many chapters are ready instead of the date', () => {
    render(
      <MemoryRouter>
        <News mangas={[manga]} />
      </MemoryRouter>,
    );
    expect(screen.getAllByText('6 capítulos listos')).toHaveLength(2);
  });

  it('announces a new issue', () => {
    renderWith('new');
    expect(screen.getByText('Ha salido el número 3: 2 series para leer de una sentada.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Abrir el número 3' }).getAttribute('href')).toBe('/numero');
    expect(screen.getByRole('link', { name: 'Leer el número' }).getAttribute('href')).toBe('/numero');
  });

  it('says how much is left of the one being read', () => {
    renderWith('reading');
    expect(screen.getByText('Vas por el número 3. Te queda una serie.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Seguir con el número' })).toBeTruthy();
  });
});

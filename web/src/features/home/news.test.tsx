import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import type { LibraryManga } from '../library/library-utils';
import { News } from './news';

const manga = {
  id: 1,
  title: 'Gathered',
  thumbnailUrl: null,
  meta: [{ key: 'lector.batch', value: '5' }],
  unreadCount: 6,
  latestUploadedChapter: { uploadDate: String(Date.now()), chapterNumber: 12 },
} as unknown as LibraryManga;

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
});

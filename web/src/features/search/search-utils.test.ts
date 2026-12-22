import { describe, expect, it } from 'vitest';
import type { LibraryManga } from '../library/library-utils';
import { searchLibrary, splitMatch } from './search-utils';

const manga = (title: string, lastReadAt = 0) =>
  ({ title, latestReadChapter: lastReadAt ? { lastReadAt: String(lastReadAt) } : null }) as LibraryManga;
const titles = (mangas: LibraryManga[]) => mangas.map((item) => item.title);

describe('searchLibrary', () => {
  it('puts first the titles that start with the query, then the words that do', () => {
    const library = [manga('Vagabond'), manga('The Boxer'), manga('Boruto')];
    expect(titles(searchLibrary(library, 'bo'))).toEqual(['Boruto', 'The Boxer', 'Vagabond']);
  });

  it('shows what was read last when nothing has been typed', () => {
    expect(titles(searchLibrary([manga('A', 1), manga('B'), manga('C', 5)], ' '))).toEqual(['C', 'A']);
  });
});

describe('splitMatch', () => {
  it('marks the match ignoring case and accents', () => {
    expect(splitMatch('Pokémon Aventuras', 'poke')).toEqual(['', 'Poké', 'mon Aventuras']);
    expect(splitMatch('Pokémon Aventuras', 'aven')).toEqual(['Pokémon ', 'Aven', 'turas']);
  });

  it('leaves the title whole without a match', () => {
    expect(splitMatch('Vagabond', 'zz')).toEqual(['Vagabond', '', '']);
  });
});

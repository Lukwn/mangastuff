import { describe, expect, it } from 'vitest';
import type { SourceItemFragment } from '../../graphql/generated/graphql';
import type { SourceManga } from './browse-queries';
import { NO_MATCH, bestMatches, sortByRelevance, titleKey, titleRank } from './search-matches';

const source = (id: string) => ({ id, displayName: id }) as SourceItemFragment;
const manga = (id: number, title: string, inLibrary = false) => ({ id, title, inLibrary }) as SourceManga;
const result = (id: string, ...mangas: SourceManga[]) => ({ source: source(id), mangas });

describe('titleKey', () => {
  it('ignores case, accents, punctuation and spacing', () => {
    for (const title of ['Real PG', 'RealPG', 'REAL: PG!', ' réal - pg ']) expect(titleKey(title)).toBe('realpg');
  });

  it('keeps non-Latin titles apart', () => {
    expect(titleKey('나 혼자만 레벨업')).toBe(titleKey('나혼자만레벨업'));
    expect(titleKey('進撃の巨人')).not.toBe(titleKey('呪術廻戦'));
  });

  it('keeps the symbols of a title that has nothing else', () => {
    expect(titleKey('!!')).toBe('!!');
    expect(titleKey('??')).not.toBe(titleKey('!!'));
  });
});

describe('titleRank', () => {
  it('ranks by how the words of the query appear', () => {
    expect(titleRank('REAL!', 'real')).toBe(0);
    expect(titleRank('Real Kiss', 'real')).toBe(1);
    expect(titleRank('The Real Face', 'real')).toBe(2);
    expect(titleRank('Realm Walker', 'real')).toBe(3);
    expect(titleRank('Solo Leveling', 'solo lev')).toBe(3);
    expect(titleRank('Unreal', 'real')).toBe(NO_MATCH);
  });

  it('wants the query words together for a whole word match', () => {
    expect(titleRank('The Solo Leveling Story', 'solo leveling')).toBe(2);
    expect(titleRank('Leveling Solo', 'solo leveling')).toBe(3);
  });

  it('does not split a word at the apostrophe', () => {
    expect(titleRank('I Don’t Want This', 'dont want')).toBe(2);
    expect(titleRank('I Dont Want This', "don't")).toBe(2);
  });

  it('matches nothing without words in the query', () => {
    expect(titleRank('!!', '!!')).toBe(NO_MATCH);
    expect(titleRank('Real', '')).toBe(NO_MATCH);
  });
});

describe('sortByRelevance', () => {
  it('sorts by similarity, stably and without mutating', () => {
    const mangas = ['Unreal', 'The Real Face', 'Other', 'Real', 'A Real Man'].map((title) => ({ title }));
    const original = [...mangas];
    expect(sortByRelevance(mangas, 'real').map((item) => item.title)).toEqual([
      'Real',
      'The Real Face',
      'A Real Man',
      'Unreal',
      'Other',
    ]);
    expect(mangas).toEqual(original);
  });
});

describe('bestMatches', () => {
  it('joins the same title across sources', () => {
    const [match, ...rest] = bestMatches(
      [result('a', manga(1, 'Real PG'), manga(2, 'Other')), result('b', manga(3, 'REAL: PG!'))],
      'real pg',
    );
    expect(rest).toEqual([]);
    expect(match?.title).toBe('Real PG');
    expect(match?.entries.map((entry) => [entry.source.id, entry.manga.id])).toEqual([
      ['a', 1],
      ['b', 3],
    ]);
    expect(match?.sourceCount).toBe(2);
  });

  it('keeps both entries of a title repeated in a source, but not a repeated manga', () => {
    const [match] = bestMatches([result('a', manga(1, 'Real'), manga(2, 'Real'), manga(1, 'Real'))], 'real');
    expect(match?.entries.map((entry) => entry.manga.id)).toEqual([1, 2]);
    expect(match?.sourceCount).toBe(1);
  });

  it('shows words that are only begun when there is nothing better', () => {
    const begun = result('a', manga(1, 'Realm Walker'));
    expect(bestMatches([begun], 'real').map((match) => match.title)).toEqual(['Realm Walker']);
    expect(bestMatches([begun, result('b', manga(2, 'The Real Face'))], 'real').map((match) => match.title)).toEqual([
      'The Real Face',
    ]);
  });

  it('puts the library ones first within a title', () => {
    const [match] = bestMatches([result('a', manga(1, 'Real')), result('b', manga(2, 'REAL', true))], 'real');
    expect(match?.entries.map((entry) => entry.manga.id)).toEqual([2, 1]);
    expect(match?.title).toBe('REAL');
  });

  it('orders by similarity, then number of sources, then appearance', () => {
    const matches = bestMatches(
      [
        result('a', manga(1, 'The Real Face'), manga(2, 'Real Kiss'), manga(3, 'Real Man'), manga(4, 'Real')),
        result('b', manga(5, 'Real Man')),
      ],
      'real',
    );
    expect(matches.map((match) => match.title)).toEqual(['Real', 'Real Man', 'Real Kiss', 'The Real Face']);
  });

  it('keeps a limited number of titles', () => {
    const mangas = Array.from({ length: 20 }, (_, index) => manga(index, `Real ${index}`));
    expect(bestMatches([result('a', ...mangas)], 'real')).toHaveLength(12);
  });
});

import { describe, expect, it } from 'vitest';
import type { DiscoverMedia } from './anilist-client';
import {
  bestTitleMatch,
  buildShelves,
  decodeAniListId,
  encodeAniListId,
  type LibraryEntry,
  pickSeeds,
  rankRecommendations,
  reasonLabel,
  titleSimilarity,
} from './recommender';

// The same cases are in android/.../RecommenderTest.kt.

const DAY = 86_400;
const NOW = 20_000 * DAY;

const entry = (id: number, daysAgo: number | null, chapter = 50): LibraryEntry => ({
  id,
  title: `Manga ${id}`,
  inLibraryAt: NOW - 10 * DAY,
  lastReadAt: daysAgo === null ? 0 : NOW - daysAgo * DAY,
  lastChapterNumber: chapter,
});

const media = (id: number, extra: Partial<DiscoverMedia> = {}) =>
  ({ id, title: { romaji: `Media ${id}`, english: null, native: null }, synonyms: [], ...extra }) as DiscoverMedia;

describe('pickSeeds', () => {
  it('puts what is being read now before old, dropped and unread mangas', () => {
    const seeds = pickSeeds([entry(1, null), entry(2, 60, 2), entry(3, 200), entry(4, 1)], NOW);
    expect(seeds.map((seed) => seed.id)).toEqual([4, 3, 2, 1]);
  });

  it('counts a manga read far in more than one just started', () => {
    expect(pickSeeds([entry(1, 1, 1), entry(2, 1, 80)], NOW, 1)[0]?.id).toBe(2);
  });
});

describe('title matching', () => {
  it('ignores case, accents, punctuation and what sources add', () => {
    expect(titleSimilarity('SOLO LEVELING (Official) [ES]', 'Solo Leveling')).toBe(1);
    expect(titleSimilarity("I'm the Max-Level Newbie", 'I’m the Max Level Newbie')).toBe(1);
  });

  it('accepts a missing subtitle and small differences, not another manga', () => {
    expect(titleSimilarity('Frieren', "Frieren: Beyond Journey's End")).toBe(0.9);
    expect(titleSimilarity('Omniscient Reader', 'Omniscient Readers')).toBeGreaterThan(0.85);
    expect(titleSimilarity('Monster', 'Monster Musume')).toBeLessThan(0.85);
    expect(titleSimilarity('Tower of God', 'The God of High School')).toBeLessThan(0.85);
  });

  it('prefers the exact title, looks at synonyms and gives up when nothing fits', () => {
    const naruto = media(1, { title: { romaji: 'Naruto: Gaiden', english: null, native: null } });
    const exact = media(2, { title: { romaji: 'NARUTO', english: null, native: null } });
    const synonym = media(3, { synonyms: ['El comienzo tras el final'] });
    expect(bestTitleMatch('Naruto', [naruto, exact])).toBe(2);
    expect(bestTitleMatch('El Comienzo Tras el Final', [exact, synonym])).toBe(3);
    expect(bestTitleMatch('Something else', [naruto, exact, synonym])).toBeNull();
  });

  it('takes the best known of those with the same title', () => {
    const obscure = media(1, { synonyms: ['Monster'], popularity: 452 });
    const famous = media(2, { synonyms: ['MONSTER'], popularity: 110_498 });
    expect(bestTitleMatch('Monster', [obscure, famous])).toBe(2);
    expect(bestTitleMatch('Monster', [famous, obscure])).toBe(2);
  });
});

describe('rankRecommendations', () => {
  const seeds = [
    { mediaId: 1, title: 'A', weight: 1 },
    { mediaId: 2, title: 'B', weight: 0.8 },
  ];

  it('prefers what several seeds agree on over many votes from one', () => {
    const ranked = rankRecommendations(
      seeds,
      new Map([
        [1, [{ id: 10, rating: 900 }, { id: 11, rating: 200 }]],
        [2, [{ id: 11, rating: 50 }]],
      ]),
    );
    expect(ranked.map((item) => item.id)).toEqual([11, 10]);
    expect(ranked[0]?.reasons).toEqual(['B', 'A']);
  });

  it('leaves out the seeds themselves and downvoted entries', () => {
    const ranked = rankRecommendations(seeds, new Map([[1, [{ id: 2, rating: 50 }, { id: 12, rating: -3 }]]]));
    expect(ranked).toEqual([]);
  });
});

describe('buildShelves', () => {
  const seeds = [{ mediaId: 1, title: 'A', weight: 1 }];
  const ranked = Array.from({ length: 30 }, (_, index) => ({ id: 100 + index, score: 30 - index, reasons: ['A'] }));
  const all = new Map(ranked.map(({ id }) => [id, media(id)]));

  it('never repeats a manga between shelves', () => {
    const { forYou, because } = buildShelves(ranked, seeds, all, () => true);
    const ids = [...forYou.map((item) => item.media.id), ...because.flatMap((shelf) => shelf.items.map((item) => item.id))];
    expect(because).toHaveLength(1);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('fills the place of a hidden manga with the next one', () => {
    const { forYou } = buildShelves(ranked, seeds, all, (item) => item.id !== 100);
    expect(forYou).toHaveLength(7);
    expect(forYou[0]?.media.id).toBe(101);
  });

  it('has no shelf for a seed with too few recommendations left', () => {
    expect(buildShelves(ranked.slice(0, 9), seeds, all, () => true).because).toEqual([]);
  });

  it('says which entry each shelf comes from', () => {
    const [shelf] = buildShelves(ranked.slice(0, 10), seeds, all, () => true).because;
    expect(shelf).toMatchObject({ title: 'A', mediaId: 1 });
    expect(shelf?.items).toHaveLength(3);
  });
});

describe('metadata', () => {
  it('remembers the match, and for a month that there is none', () => {
    expect(decodeAniListId(encodeAniListId(105398, NOW), NOW)).toBe(105398);
    expect(decodeAniListId(encodeAniListId(null, NOW), NOW + 29 * DAY)).toBeNull();
    expect(decodeAniListId(encodeAniListId(null, NOW), NOW + 31 * DAY)).toBeUndefined();
    expect(decodeAniListId(undefined, NOW)).toBeUndefined();
    expect(decodeAniListId('garbage', NOW)).toBeUndefined();
  });
});

describe('reasonLabel', () => {
  it('names at most two mangas', () => {
    expect(reasonLabel(['A'])).toBe('Por A');
    expect(reasonLabel(['A', 'B'])).toBe('Por A y B');
    expect(reasonLabel(['A', 'B', 'C', 'D'])).toBe('Por A, B y 2 más');
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchDiscoverBrowse, fetchRecommendationGraph, matchTitles } from './anilist-client';

function mockAniList(data: unknown, status = 200) {
  const mock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ data }), { status }));
  vi.stubGlobal('fetch', mock);
  return () => JSON.parse(String(mock.mock.calls[0]?.[1]?.body)) as { query: string; variables: Record<string, unknown> };
}

afterEach(() => vi.unstubAllGlobals());

describe('fetchRecommendationGraph', () => {
  it('keeps mangas only: no anime, novels, adult, deleted or repeated entries', async () => {
    const node = (id: number, extra: object = {}) => ({
      rating: 5,
      mediaRecommendation: { id, type: 'MANGA', format: 'MANGA', isAdult: false, ...extra },
    });
    mockAniList({
      page: {
        media: [
          {
            id: 1,
            recommendations: {
              nodes: [
                node(10),
                node(10),
                node(11, { type: 'ANIME', format: 'TV' }),
                node(12, { format: 'NOVEL' }),
                node(13, { isAdult: true }),
                { rating: 3, mediaRecommendation: null },
              ],
            },
          },
        ],
      },
    });
    expect(await fetchRecommendationGraph([1])).toEqual(new Map([[1, [{ id: 10, rating: 5 }]]]));
  });
});

describe('matchTitles', () => {
  it('searches every title in one request, without what the source added', async () => {
    const media = { id: 7, title: { romaji: 'Solo Leveling', english: null, native: null }, synonyms: [] };
    const request = mockAniList({ s0: { media: [media] }, s1: { media: [media] } });
    expect(await matchTitles(['Solo Leveling (Official)', 'My own comic'])).toEqual([7, null]);
    expect(request().variables).toEqual({ q0: 'Solo Leveling', q1: 'My own comic' });
  });
});

describe('fetchDiscoverBrowse', () => {
  it('omits unset filters: AniList returns nothing for an explicit null', async () => {
    const request = mockAniList({ browse: { media: [], pageInfo: { hasNextPage: false } } });
    const base = { page: 1, origin: 'ALL', genres: [], status: 'ALL', sort: 'POPULAR', minStartDate: 0 } as const;
    await fetchDiscoverBrowse({ ...base, tags: [] });
    expect(request().variables).toEqual({ page: 1, sort: ['POPULARITY_DESC'] });
  });

  it('explains the rate limit', async () => {
    mockAniList(null, 429);
    await expect(matchTitles(['A'])).rejects.toThrow('limitado');
  });
});

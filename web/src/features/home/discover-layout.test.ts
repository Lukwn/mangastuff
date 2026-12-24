import { describe, expect, it } from 'vitest';
import type { DiscoverMedia } from './anilist-client';
import { authorsLabel, genresLabel, layoutDiscover, leadReason, volumesLabel } from './discover-layout';

// The same cases go in android/.../DiscoverLayoutTest.kt.

const media = (id: number, extra: Partial<DiscoverMedia> = {}) =>
  ({ id, bannerImage: null, genres: [], status: null, countryOfOrigin: 'JP', ...extra }) as DiscoverMedia;

const range = (from: number, count: number) => Array.from({ length: count }, (_, index) => media(from + index));

const suggest = (items: DiscoverMedia[]) => items.map((item) => ({ media: item, reasons: ['A'] }));

const ids = (items: readonly DiscoverMedia[]) => items.map((item) => item.id);

const lay = (input: Partial<Parameters<typeof layoutDiscover>[0]>) =>
  layoutDiscover({ forYou: [], because: [], trending: [], newReleases: [], isKnown: () => false, ...input });

describe('layoutDiscover', () => {
  it('opens with one of the first three that has a wide illustration', () => {
    const items = range(1, 8);
    items[2] = media(3, { bannerImage: 'wide' });
    const { lead, more } = lay({ forYou: suggest(items) });
    expect(lead?.media.id).toBe(3);
    expect(ids(more.map((item) => item.media))).toEqual([1, 2, 4, 5, 6, 7]);
  });

  it('opens with the first one if none of them has', () => {
    const items = range(1, 5);
    items[3] = media(4, { bannerImage: 'wide' });
    expect(lay({ forYou: suggest(items) }).lead?.media.id).toBe(1);
    expect(lay({}).lead).toBeNull();
  });

  it('keeps shelves in full rows of three', () => {
    const shelf = (mediaId: number, items: DiscoverMedia[]) => ({ title: `S${mediaId}`, mediaId, items });
    const { because } = lay({
      because: [shelf(1, range(10, 7)), shelf(2, range(20, 5)), shelf(3, range(30, 2))],
    });
    expect(because.map((item) => [item.mediaId, item.items.length])).toEqual([
      [1, 6],
      [2, 3],
    ]);
  });

  it('never repeats a manga nor shows a known one', () => {
    const { lead, more, because, popular, newReleases } = lay({
      forYou: suggest(range(1, 7)),
      because: [{ title: 'S', mediaId: 9, items: [media(1), ...range(10, 4)] }],
      trending: [...range(1, 7), ...range(10, 30)],
      newReleases: range(1, 60),
      isKnown: (item) => item.id === 2 || item.id === 11,
    });
    const shown = [
      ...(lead ? [lead.media] : []),
      ...more.map((item) => item.media),
      ...because.flatMap((item) => item.items),
      ...popular,
      ...newReleases,
    ];
    expect(new Set(ids(shown)).size).toBe(shown.length);
    expect(ids(shown)).not.toContain(2);
    expect(ids(shown)).not.toContain(11);
    expect(ids(because[0]!.items)).toEqual([10, 12, 13]);
    expect(popular).toHaveLength(10);
    expect(newReleases).toHaveLength(6);
  });

  it('has no ranking with fewer than three', () => {
    const { popular, newReleases } = lay({ trending: range(1, 2), newReleases: range(1, 3) });
    expect(popular).toEqual([]);
    expect(ids(newReleases)).toEqual([1, 2, 3]);
  });
});

describe('leadReason', () => {
  const text = (parts: ReturnType<typeof leadReason>) => parts.map((part) => part.text).join('');
  const strong = (parts: ReturnType<typeof leadReason>) => parts.filter((part) => part.strong).map((part) => part.text);

  it('names at most two titles', () => {
    expect(text(leadReason(['Vagabond'], []))).toBe('Para ti, porque lees Vagabond.');
    const parts = leadReason(['Vagabond', 'Berserk', 'Real'], []);
    expect(text(parts)).toBe('Para ti, porque lees Vagabond y Berserk.');
    expect(strong(parts)).toEqual(['Vagabond', 'Berserk']);
  });

  it('gives the genres when there are no titles', () => {
    const parts = leadReason([], ['Acción', 'Drama']);
    expect(text(parts)).toBe('Para ti, por los géneros de tu biblioteca: acción y drama.');
    expect(strong(parts)).toEqual(['acción', 'drama']);
  });
});

describe('volumesLabel', () => {
  it('counts volumes only once finished', () => {
    expect(volumesLabel(media(1, { status: 'FINISHED', volumes: 31 }))).toBe('31 tomos, terminado');
    expect(volumesLabel(media(1, { status: 'FINISHED', volumes: 1 }))).toBe('1 tomo, terminado');
    expect(volumesLabel(media(1, { status: 'FINISHED' }))).toBe('Terminado');
    expect(volumesLabel(media(1, { status: 'RELEASING', volumes: 5 }))).toBe('En publicación');
    expect(volumesLabel(media(1, { status: 'HIATUS' }))).toBe('En pausa');
    expect(volumesLabel(media(1, { status: 'CANCELLED' }))).toBe('Cancelado');
    expect(volumesLabel(media(1, { status: 'NOT_YET_RELEASED' }))).toBeNull();
  });
});

describe('genresLabel', () => {
  const genres = ['Action', 'Adventure', 'Drama'];

  it('writes them as a sentence', () => {
    expect(genresLabel(media(1, { genres }), 3, true)).toBe('Acción, aventura y drama');
    expect(genresLabel(media(1, { genres }), 2, false)).toBe('Acción y aventura');
    expect(genresLabel(media(1), 3, false)).toBeNull();
  });

  it('puts the origin first when origins are mixed and it is not Japanese', () => {
    const korean = media(1, { genres: ['Action', 'Drama'], countryOfOrigin: 'KR' });
    expect(genresLabel(korean, 3, true)).toBe('Manhwa, acción y drama');
    expect(genresLabel(korean, 3, false)).toBe('Acción y drama');
  });
});

describe('authorsLabel', () => {
  it('names two creators at most, and nothing for what was saved without them', () => {
    const edge = (id: number, role: string) => ({ role, node: { id, name: { full: `N${id}`, native: null } } });
    const staff = { edges: [edge(1, 'Story'), edge(2, 'Translator'), edge(3, 'Art'), edge(4, 'Art')] };
    expect(authorsLabel(media(1, { staff }))).toBe('N1 y N3');
    expect(authorsLabel(media(1))).toBeNull();
  });
});

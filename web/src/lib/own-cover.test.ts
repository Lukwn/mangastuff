import { describe, expect, it } from 'vitest';
import { coverOf, ownCover, ownCoverId } from './own-cover';

const ID = '0b8f6a52-3c1e-4d0a-9f57-2a4c8e1b7d90';
const meta = (value: string) => [{ key: 'lector.cover', value }];

describe('own cover', () => {
  it('takes the place of the thumbnail', () => {
    expect(ownCover(meta(ID))).toBe(`/api/clips/covers/${ID}`);
    expect(coverOf({ thumbnailUrl: '/source.jpg', meta: meta(ID) })).toBe(`/api/clips/covers/${ID}`);
  });

  it('is ignored when empty or not an id', () => {
    for (const value of ['', 'nonsense', '../../graphql', `${ID}/x`]) {
      expect(ownCover(meta(value))).toBeNull();
      expect(ownCoverId(meta(value))).toBe('');
      expect(coverOf({ thumbnailUrl: '/source.jpg', meta: meta(value) })).toBe('/source.jpg');
    }
    expect(coverOf({ thumbnailUrl: null, meta: [] })).toBeNull();
  });
});

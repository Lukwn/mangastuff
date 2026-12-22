import { describe, expect, it } from 'vitest';
import { isVertical, openingPages } from './tome-utils';

describe('isVertical', () => {
  it('knows webtoons by their genres', () => {
    expect(isVertical(['Action', 'Long Strip'])).toBe(true);
    expect(isVertical(['Manhwa'])).toBe(true);
    expect(isVertical(['Action', 'Samurai'])).toBe(false);
  });
});

describe('openingPages', () => {
  it('is one page unless the reader shows two', () => {
    expect(openingPages(20, 4, { double: false, coverOffset: true })).toEqual({ under: 4, back: null });
  });

  it('opens at the spread of the page, the first one on the back of the cover', () => {
    expect(openingPages(20, 4, { double: true, coverOffset: true })).toEqual({ under: 4, back: 3 });
    expect(openingPages(20, 0, { double: true, coverOffset: true })).toEqual({ under: 0, back: null });
  });

  it('does not go past the end', () => {
    expect(openingPages(3, 9, { double: false, coverOffset: false })).toEqual({ under: 2, back: null });
    expect(openingPages(0, 0, { double: false, coverOffset: false })).toEqual({ under: null, back: null });
  });
});

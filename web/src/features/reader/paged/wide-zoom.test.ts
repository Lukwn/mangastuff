import { describe, expect, it } from 'vitest';
import { halfPageTransform, halfPageZoom } from './wide-zoom';

const PAGE = { width: 2000, height: 1400 };
const PHONE = { width: 390, height: 844 };

describe('halfPageZoom', () => {
  it('fills the width of a phone with half a page', () => {
    expect(halfPageZoom(PHONE, PAGE)).toEqual({ zoom: 2, shift: 195 });
  });

  it('shows the half at the reading side', () => {
    const half = halfPageZoom(PHONE, PAGE)!;
    // In RTL reading starts on the right.
    expect(halfPageTransform(half, -1, true)).toBe('translateX(-195px) scale(2)');
    expect(halfPageTransform(half, 1, true)).toBe('translateX(195px) scale(2)');
    expect(halfPageTransform(half, -1, false)).toBe('translateX(195px) scale(2)');
    expect(halfPageTransform(half, 1, false)).toBe('translateX(-195px) scale(2)');
  });

  it('leaves a page whole when the screen is wide enough', () => {
    expect(halfPageZoom({ width: 1920, height: 1080 }, PAGE)).toBeNull();
  });

  it('leaves a tall page and an unmeasured view alone', () => {
    expect(halfPageZoom(PHONE, { width: 1000, height: 1400 })).toBeNull();
    expect(halfPageZoom({ width: 0, height: 0 }, PAGE)).toBeNull();
  });

  it('cuts neither the half nor the height on a portrait tablet', () => {
    const half = halfPageZoom({ width: 800, height: 1280 }, PAGE)!;
    expect(half.zoom).toBeCloseTo(2);
    expect(half.shift).toBeCloseTo(400);
    // Nearly square: the height is what limits it.
    expect(halfPageZoom({ width: 800, height: 840 }, PAGE)!.zoom).toBeCloseTo(1.5);
  });
});

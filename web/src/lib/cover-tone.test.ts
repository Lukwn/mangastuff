import { describe, expect, it } from 'vitest';
import { isLight, pickTone } from './cover-tone';

const pixels = (...groups: [count: number, r: number, g: number, b: number][]) =>
  groups.flatMap(([count, r, g, b]) => Array.from({ length: count }, () => [r, g, b, 255]).flat());

describe('pickTone', () => {
  it('prefers a vivid colour to a larger plain one', () => {
    expect(pickTone(pixels([60, 250, 250, 250], [30, 210, 20, 20]))).toBe('rgb(210 20 20)');
  });

  it('settles for a plain colour when there is nothing else', () => {
    expect(pickTone(pixels([90, 240, 240, 240], [5, 20, 20, 20]))).toBe('rgb(240 240 240)');
  });
});

describe('isLight', () => {
  it('tells apart what needs dark letters', () => {
    expect(isLight('rgb(255 210 31)')).toBe(true);
    expect(isLight('rgb(120 20 20)')).toBe(false);
  });
});

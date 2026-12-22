import { describe, expect, it } from 'vitest';
import { bezelProfile, lensMap } from './liquid-glass';

const at = (map: ReturnType<typeof lensMap>, width: number, x: number, y: number) =>
  Array.from(map.data.slice((y * width + x) * 4, (y * width + x) * 4 + 2));

describe('bezelProfile', () => {
  it('bends most near the edge and nothing where the glass becomes flat', () => {
    const profile = bezelProfile(64, 26, 34);
    expect(profile.every((value) => Number.isFinite(value) && value >= 0)).toBe(true);
    expect(profile.indexOf(Math.max(...profile))).toBeLessThan(16);
    expect(profile.at(-1)).toBeLessThan(0.01);
  });
});

describe('lensMap', () => {
  const map = lensMap(200, 100, 30);

  it('leaves the middle alone', () => {
    expect(at(map, 200, 100, 50)).toEqual([128, 128]);
  });

  it('looks inwards from each side, never outside the panel', () => {
    expect(at(map, 200, 2, 50)[0]).toBeGreaterThan(200);
    expect(at(map, 200, 197, 50)[0]).toBeLessThan(56);
    expect(at(map, 200, 100, 2)[1]).toBeGreaterThan(200);
    expect(at(map, 200, 100, 97)[1]).toBeLessThan(56);
  });

  it('follows the curve of the corners', () => {
    const [x, y] = at(map, 200, 11, 11);
    expect(x).toBeGreaterThan(140);
    expect(x).toBe(y);
  });

  it('does not touch what the rounded corners cut off', () => {
    expect(at(map, 200, 0, 0)).toEqual([128, 128]);
  });
});

import { describe, expect, it } from 'vitest';
import { inkIn } from './ink';

const SIZE = 64;

/** Opaque grey pixels, with the lightness `value` gives each column, from 0 to 1. */
const grey = (value: (x: number) => number) =>
  Array.from({ length: SIZE * SIZE }, (_, at) => {
    const level = Math.round(value(at % SIZE) * 255);
    return [level, level, level, 255];
  }).flat();

const alphas = (ink: Uint8ClampedArray) => ink.filter((_, at) => at % 4 === 3);

describe('inkIn', () => {
  it('gives back as many pixels as it takes', () => {
    expect(inkIn(grey(() => 0.5), SIZE, SIZE, 1)).toHaveLength(SIZE * SIZE * 4);
  });

  it('leaves flat white clean and covers flat black', () => {
    expect(alphas(inkIn(grey(() => 1), SIZE, SIZE, 1)).every((alpha) => alpha === 0)).toBe(true);
    expect(alphas(inkIn(grey(() => 0), SIZE, SIZE, 1)).every((alpha) => alpha === 255)).toBe(true);
  });

  it('leaves a flat mid grey clean once exposed', () => {
    expect(alphas(inkIn(grey(() => 0.5), SIZE, SIZE, 1.2)).every((alpha) => alpha === 0)).toBe(true);
  });

  it('inks a thin line that is darker than its surroundings, and nothing away from it', () => {
    const ink = alphas(inkIn(grey((x) => (x >= 30 && x < 34 ? 0.35 : 0.8)), SIZE, SIZE, 1));
    const row = ink.slice((SIZE / 2) * SIZE, (SIZE / 2 + 1) * SIZE);
    expect(row[31]).toBe(255);
    expect(row[32]).toBe(255);
    expect([...row.slice(0, 24), ...row.slice(40)].every((alpha) => alpha === 0)).toBe(true);
  });
});

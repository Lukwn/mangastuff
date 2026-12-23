import { describe, expect, it } from 'vitest';
import { NO_TRIM, findMargins, pairMargins } from './page-trim';

const W = 400;
const H = 600;

/** A page of one grey level with rectangles of others painted on it. */
function page(paper: number, ...rects: [x: number, y: number, w: number, h: number, grey: number][]) {
  const data = new Uint8ClampedArray(W * H * 4).fill(paper);
  for (const [x, y, w, h, grey] of rects) {
    for (let row = y; row < y + h; row++) data.fill(grey, (row * W + x) * 4, (row * W + x + w) * 4);
  }
  return { data, width: W, height: H };
}

describe('page margins', () => {
  it('leaves a blank page alone, white or black', () => {
    expect(findMargins(page(255))).toEqual(NO_TRIM);
    expect(findMargins(page(0))).toEqual(NO_TRIM);
  });

  it('cuts the border around the drawing, leaving a hair of paper', () => {
    for (const [paper, ink] of [
      [255, 0],
      [0, 255],
    ] as const) {
      const found = findMargins(page(paper, [40, 30, 320, 540, ink]));
      expect(found.left).toBeCloseTo(0.1 - 0.006);
      expect(found.right).toBeCloseTo(0.1 - 0.006);
      expect(found.top).toBeCloseTo(0.05 - 0.006);
      expect(found.bottom).toBeCloseTo(0.05 - 0.006);
    }
  });

  it('cuts nothing from a full bleed page', () => {
    expect(findMargins(page(128))).toEqual(NO_TRIM);
    expect(findMargins(page(255, [0, 0, W, H, 40]))).toEqual(NO_TRIM);
  });

  it('cuts nothing from a nearly empty page', () => {
    expect(findMargins(page(255, [180, 280, 40, 40, 0]))).toEqual(NO_TRIM);
  });

  it('never cuts more than 15 %, nor less than it can be seen', () => {
    expect(findMargins(page(255, [96, 0, 208, H, 0])).left).toBe(0.15);
    expect(findMargins(page(255, [6, 0, 394, H, 0])).left).toBe(0);
  });

  it('keeps text in the margin, but tolerates specks', () => {
    const text = findMargins(page(255, [40, 30, 320, 540, 0], [180, 8, 3, 6, 0]));
    expect(text.top).toBeLessThan(0.012);
    const specks = findMargins(page(255, [40, 30, 320, 540, 0], [180, 8, 1, 1, 200]));
    expect(specks.top).toBeCloseTo(0.05 - 0.006);
  });

  it('cuts both pages of a spread alike', () => {
    const [left, right] = pairMargins(
      { top: 0.05, right: 0.02, bottom: 0.1, left: 0.08 },
      { top: 0.03, right: 0.06, bottom: 0.12, left: 0.04 },
    );
    expect(left).toEqual({ top: 0.03, bottom: 0.1, left: 0.06, right: 0.02 });
    expect(right).toEqual({ top: 0.03, bottom: 0.1, left: 0.02, right: 0.06 });
  });
});

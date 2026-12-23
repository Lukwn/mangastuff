import { describe, expect, it } from 'vitest';
import { type Pixels, findPanels } from './find-panels';

function page(width: number, height: number, paper: number): Pixels {
  const data = new Uint8ClampedArray(width * height * 4).fill(paper);
  return { data, width, height };
}

function fill(pixels: Pixels, x: number, y: number, width: number, height: number, value: number) {
  for (let row = y; row < y + height; row++) {
    pixels.data.fill(value, (row * pixels.width + x) * 4, (row * pixels.width + x + width) * 4);
  }
}

/** A panel: ink border around a grey drawing. */
function panel(pixels: Pixels, x: number, y: number, width: number, height: number) {
  fill(pixels, x, y, width, height, 0);
  fill(pixels, x + 4, y + 4, width - 8, height - 8, 140);
}

const rounded = (value: number) => Math.round(value * 50) / 50;
const corners = (pixels: Pixels) =>
  findPanels(pixels)
    .map((a) => [rounded(a.x), rounded(a.y), rounded(a.width), rounded(a.height)])
    .sort((a, b) => a[1]! - b[1]! || a[0]! - b[0]!);

describe('findPanels', () => {
  it('finds the panels the white gutters surround', () => {
    const pixels = page(400, 600, 255);
    panel(pixels, 20, 20, 360, 260);
    panel(pixels, 20, 300, 170, 280);
    panel(pixels, 210, 300, 170, 280);
    expect(corners(pixels)).toEqual([
      [0.06, 0.04, 0.9, 0.42],
      [0.06, 0.5, 0.42, 0.46],
      [0.52, 0.5, 0.42, 0.46],
    ]);
  });

  it('also reads black gutters', () => {
    const pixels = page(400, 600, 0);
    fill(pixels, 20, 20, 360, 260, 140);
    fill(pixels, 20, 300, 360, 280, 140);
    expect(findPanels(pixels)).toHaveLength(2);
  });

  it('splits panels that a thin line separates', () => {
    const pixels = page(400, 600, 255);
    panel(pixels, 20, 20, 180, 560);
    // Two pixels of paper: too thin for the background to flow in.
    panel(pixels, 202, 20, 178, 560);
    expect(corners(pixels)).toHaveLength(2);
  });

  it('takes a page without gutters as a single panel', () => {
    for (const paper of [255, 140]) expect(corners(page(400, 600, paper))).toEqual([[0, 0, 1, 1]]);
  });
});

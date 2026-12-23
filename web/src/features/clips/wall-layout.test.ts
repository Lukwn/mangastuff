import { describe, expect, it } from 'vitest';
import { layoutWall } from './wall-layout';

const items = (...ratios: number[]) => ratios.map((ratio, id) => ({ id, ratio }));

describe('layoutWall', () => {
  it('keeps proportions and fills the width on every row but the last', () => {
    const { boxes, height } = layoutWall(items(0.7, 1.5, 0.6, 2, 1, 0.8, 1.3, 0.5, 1.1), 1200);
    for (const box of boxes) expect(box.width / box.height).toBeCloseTo(box.item.ratio, 5);
    const rows = [...new Set(boxes.map((box) => box.y))].map((y) => boxes.filter((box) => box.y === y));
    for (const row of rows.slice(0, -1)) {
      const last = row[row.length - 1]!;
      expect(last.x + last.width).toBeCloseTo(1200, 5);
    }
    const bottom = boxes[boxes.length - 1]!;
    expect(height).toBeCloseTo(bottom.y + bottom.height, 5);
  });

  it('does not stretch a lonely last row', () => {
    const [box] = layoutWall(items(0.7), 1200).boxes;
    expect(box!.height).toBeCloseTo(1200 * 0.26 * 1.15, 5);
    expect(box!.width).toBeLessThan(1200);
  });

  it('never overflows, even with a very wide clipping', () => {
    for (const box of layoutWall(items(6, 0.2, 3), 360).boxes) expect(box.x + box.width).toBeLessThanOrEqual(360.001);
  });

  it('is empty without width', () => {
    expect(layoutWall(items(1), 0)).toEqual({ boxes: [], height: 0 });
  });
});

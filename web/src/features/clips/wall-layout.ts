export interface WallBox<T> {
  item: T;
  x: number;
  y: number;
  width: number;
  height: number;
}

const PHONE_WIDTH = 640;
/** Row heights take turns, so that the wall does not read as a grid. */
const PHONE_RHYTHM = [1.35, 0.8, 1.05, 0.7];
const RHYTHM = [1.3, 0.85, 1.1, 0.75, 1];

/**
 * Justified rows: every clipping keeps its own proportions (`ratio` = width / height) and each
 * row fills the width. The last row is not stretched.
 * Android has the same in `WallLayout.kt`: change both.
 */
export function layoutWall<T extends { ratio: number }>(
  items: readonly T[],
  width: number,
): { boxes: WallBox<T>[]; height: number } {
  const boxes: WallBox<T>[] = [];
  if (width <= 0) return { boxes, height: 0 };
  const phone = width < PHONE_WIDTH;
  const gap = phone ? 5 : 8;
  const base = phone ? 190 : Math.min(360, width * 0.26);
  const rhythm = phone ? PHONE_RHYTHM : RHYTHM;

  let row: T[] = [];
  let y = 0;
  let rows = 0;
  const fillHeight = () => (width - gap * (row.length - 1)) / row.reduce((total, item) => total + item.ratio, 0);
  const place = (height: number) => {
    let x = 0;
    for (const item of row) {
      boxes.push({ item, x, y, width: item.ratio * height, height });
      x += item.ratio * height + gap;
    }
    y += height + gap;
    rows++;
    row = [];
  };

  for (const item of items) {
    row.push(item);
    const height = fillHeight();
    if (height <= base * rhythm[rows % rhythm.length]! * 1.12) place(height);
  }
  if (row.length > 0) place(Math.min(fillHeight(), base * 1.15));
  return { boxes, height: Math.max(0, y - gap) };
}

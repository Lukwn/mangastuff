import type { Area } from '../../clips/clips-api';

/** RGBA pixels, as `getImageData` gives them. */
export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Panels of a page: the gutters are the background joined to the margins, and what it surrounds
 * are panels. `fine` is the same picture, larger, to look for lines too thin for `flood`.
 * Tuned over real pages: flood at up to 480 px wide, fine at up to 800.
 * Android has the same in `FindPanels.kt`: change both.
 */
export function findPanels(flood: Pixels, fine: Pixels = flood): Area[] {
  const { data, width: w, height: h } = flood;
  const n = w * h;
  let best: Box[] = [];
  for (const paper of ['white', 'black'] as const) {
    const background = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const r = data[i * 4]!;
      const g = data[i * 4 + 1]!;
      const b = data[i * 4 + 2]!;
      background[i] = paper === 'white' ? +(Math.min(r, g, b) > 222) : +(Math.max(r, g, b) < 26);
    }
    const panels = panelsOn(background, w, h);
    const covered = panels.reduce((total, box) => total + box.w * box.h, 0);
    if (panels.length > best.length && covered > 0.45) best = panels;
  }
  // A hair inside, so that the paper around it never shows.
  const tx = 1.6 / w;
  const ty = 1.6 / h;
  return best
    .flatMap((box) => splitThin(fine, box))
    .map((box) => ({ x: box.x + tx, y: box.y + ty, width: box.w - 2 * tx, height: box.h - 2 * ty }));
}

function panelsOn(background: Uint8Array, w: number, h: number): Box[] {
  const n = w * h;
  // Solid runs only: thin gaps in a drawing must not let the background in.
  const R = 1;
  const core = new Uint8Array(n);
  for (let y = R; y < h - R; y++) {
    for (let x = R; x < w - R; x++) {
      let solid = 1;
      for (let j = -R; j <= R && solid; j++) {
        for (let i = -R; i <= R; i++) {
          if (!background[(y + j) * w + x + i]) {
            solid = 0;
            break;
          }
        }
      }
      core[y * w + x] = solid;
    }
  }

  const outside = new Uint8Array(n);
  const stack: number[] = [];
  const seed = (x: number, y: number) => {
    const i = y * w + x;
    if (core[i] && !outside[i]) {
      outside[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < w; x++) {
    seed(x, R);
    seed(x, h - 1 - R);
  }
  for (let y = 0; y < h; y++) {
    seed(R, y);
    seed(w - 1 - R, y);
  }
  while (stack.length > 0) {
    const i = stack.pop()!;
    for (const j of [i - 1, i + 1, i - w, i + w]) {
      if (j >= 0 && j < n && core[j] && !outside[j]) {
        outside[j] = 1;
        stack.push(j);
      }
    }
  }

  const grown = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (!outside[i]) continue;
    for (const j of [i, i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < n && background[j]) grown[j] = 1;
  }

  const seen = new Uint8Array(n);
  const boxes: (Box & { area: number })[] = [];
  const visit = (i: number) => {
    if (!grown[i] && !seen[i]) {
      seen[i] = 1;
      stack.push(i);
    }
  };
  for (let start = 0; start < n; start++) {
    if (grown[start] || seen[start]) continue;
    let x0 = w;
    let y0 = h;
    let x1 = 0;
    let y1 = 0;
    let area = 0;
    visit(start);
    while (stack.length > 0) {
      const i = stack.pop()!;
      const x = i % w;
      const y = (i / w) | 0;
      area++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x > 0) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (y > 0) visit(i - w);
      if (y < h - 1) visit(i + w);
    }
    boxes.push({ x: x0 / w, y: y0 / h, w: (x1 - x0 + 1) / w, h: (y1 - y0 + 1) / h, area: area / n });
  }

  return boxes
    .filter((box) => box.w > 0.12 && box.h > 0.05 && box.area > 0.012 && box.area / (box.w * box.h) > 0.3)
    .filter(
      (box, _, all) =>
        !all.some(
          (other) =>
            other !== box &&
            other.area > box.area &&
            box.x >= other.x - 0.01 &&
            box.y >= other.y - 0.01 &&
            box.x + box.w <= other.x + other.w + 0.01 &&
            box.y + box.h <= other.y + other.h + 0.01,
        ),
    );
}

/** Panels almost touching: a thin light line with an ink border on both sides, from edge to edge. */
function splitThin(fine: Pixels, box: Box, depth = 0): Box[] {
  const { width: W, height: H } = fine;
  const w = Math.round(box.w * W);
  const h = Math.round(box.h * H);
  if (depth > 2 || w < 60 || h < 40) return [box];
  const region = sample(fine, box.x * W, box.y * H, w, h);

  for (const across of [true, false]) {
    const length = across ? w : h;
    const run = across ? h : w;
    const light = new Float32Array(length);
    const dark = new Float32Array(length);
    const from = Math.round(run * 0.04);
    const to = run - from;
    for (let a = 0; a < length; a++) {
      let pale = 0;
      let ink = 0;
      for (let b = from; b < to; b++) {
        const value = region[across ? b * w + a : a * w + b]!;
        if (value > 190) pale++;
        if (value < 120) ink++;
      }
      light[a] = pale / (to - from);
      dark[a] = ink / (to - from);
    }
    const inkNear = (a: number, side: 1 | -1) => {
      let most = 0;
      for (let j = 1; j <= 5; j++) most = Math.max(most, dark[a + side * j] ?? 0);
      return most;
    };
    for (let a = Math.round(length * 0.12); a < length * 0.88; a++) {
      if (light[a]! > 0.93 && inkNear(a, -1) > 0.62 && inkNear(a, 1) > 0.62) {
        const t = a / length;
        const one = across ? { ...box, w: box.w * t } : { ...box, h: box.h * t };
        const two = across
          ? { ...box, x: box.x + box.w * t, w: box.w * (1 - t) }
          : { ...box, y: box.y + box.h * t, h: box.h * (1 - t) };
        return [...splitThin(fine, one, depth + 1), ...splitThin(fine, two, depth + 1)];
      }
    }
  }
  return [box];
}

/**
 * Brightness of a `width` × `height` window that may start between pixels, interpolated: thin
 * lines soften just as they did in the copies the thresholds were tuned on.
 */
function sample({ data, width: W, height: H }: Pixels, left: number, top: number, width: number, height: number) {
  const out = new Float32Array(width * height);
  const value = (x: number, y: number) => {
    const i = (Math.min(y, H - 1) * W + Math.min(x, W - 1)) * 4;
    return (data[i]! + data[i + 1]! + data[i + 2]!) / 3;
  };
  const x0 = Math.floor(left);
  const y0 = Math.floor(top);
  const fx = left - x0;
  const fy = top - y0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const above = value(x0 + x, y0 + y) * (1 - fx) + value(x0 + x + 1, y0 + y) * fx;
      const below = value(x0 + x, y0 + y + 1) * (1 - fx) + value(x0 + x + 1, y0 + y + 1) * fx;
      out[y * width + x] = above * (1 - fy) + below * fy;
    }
  }
  return out;
}

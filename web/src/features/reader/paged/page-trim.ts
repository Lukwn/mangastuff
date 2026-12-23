import type { Area } from '../../clips/clips-api';
import { WHOLE_PAGE } from '../clipping/clip-area';
import type { Pixels } from '../clipping/find-panels';

// Android has the same in `PageTrim.kt`: change both. Tuned over 219 real pages.

/** What is cut from each edge of a page, in fractions of its size. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const NO_TRIM: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

const SAMPLE_WIDTH = 400;
/** Share of a line that may be weak ink (specks) and still count as margin. */
const SPECKS = 0.004;
/** A hair of paper is left around the drawing. */
const HAIR = 0.006;
const MIN_CUT = 0.012;
const MAX_CUT = 0.15;

type Paper = 'white' | 'black';

/** Lines from one edge that are only paper. `offset` is the first byte of pixel `i` of `line`. */
function cleanLines(
  data: Uint8ClampedArray,
  paper: Paper,
  lines: number,
  length: number,
  offset: (line: number, i: number) => number,
): number {
  const allowed = Math.floor(length * SPECKS);
  for (let line = 0; line < lines; line++) {
    let weak = 0;
    for (let i = 0; i < length; i++) {
      const at = offset(line, i);
      const r = data[at]!;
      const g = data[at + 1]!;
      const b = data[at + 2]!;
      const lo = Math.min(r, g, b);
      const hi = Math.max(r, g, b);
      if (paper === 'white' ? lo <= 160 : hi >= 90) return line;
      if ((paper === 'white' ? lo <= 222 : hi >= 26) && ++weak > allowed) return line;
    }
  }
  return lines;
}

const cut = (margin: number) => {
  const value = margin - HAIR;
  return value < MIN_CUT ? 0 : Math.min(value, MAX_CUT);
};

/** The white or black border of a page, from the page scaled down to 400 px wide. */
export function findMargins({ data, width, height }: Pixels): Insets {
  const margin = (lines: number, length: number, offset: (line: number, i: number) => number) =>
    Math.max(cleanLines(data, 'white', lines, length, offset), cleanLines(data, 'black', lines, length, offset)) / lines;
  const top = margin(height, width, (line, i) => (line * width + i) * 4);
  const bottom = margin(height, width, (line, i) => ((height - 1 - line) * width + i) * 4);
  const left = margin(width, height, (line, i) => (i * width + line) * 4);
  const right = margin(width, height, (line, i) => (i * width + width - 1 - line) * 4);
  // A nearly empty page is left as it is.
  if (left + right > 0.5 || top + bottom > 0.5) return NO_TRIM;
  return { top: cut(top), right: cut(right), bottom: cut(bottom), left: cut(left) };
}

/**
 * The two pages of a spread, as seen on screen. Both lose the same, so that a drawing
 * crossing the gutter stays aligned.
 */
export function pairMargins(left: Insets, right: Insets): [Insets, Insets] {
  const top = Math.min(left.top, right.top);
  const bottom = Math.min(left.bottom, right.bottom);
  const outer = Math.min(left.left, right.right);
  const inner = Math.min(left.right, right.left);
  return [
    { top, bottom, left: outer, right: inner },
    { top, bottom, left: inner, right: outer },
  ];
}

export function measureMargins(image: HTMLImageElement): Insets {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(SAMPLE_WIDTH, image.naturalWidth);
    canvas.height = Math.max(1, Math.round((image.naturalHeight * canvas.width) / image.naturalWidth));
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return findMargins(context.getImageData(0, 0, canvas.width, canvas.height));
  } catch {
    return NO_TRIM;
  }
}

/** Without `object-view-box` there is no way to draw the trimmed page: the setting is not offered. */
export const canTrim = () => typeof CSS !== 'undefined' && CSS.supports('object-view-box', 'inset(0)');

export const hasTrim = ({ top, right, bottom, left }: Insets) => top > 0 || right > 0 || bottom > 0 || left > 0;

/** The part of the page left in view. */
export const shownArea = ({ top, right, bottom, left }: Insets): Area =>
  hasTrim({ top, right, bottom, left })
    ? { x: left, y: top, width: 1 - left - right, height: 1 - top - bottom }
    : WHOLE_PAGE;

/** CSS `inset()` that leaves only `area` of an element or picture. */
export const insetCss = ({ x, y, width, height }: Area) =>
  `inset(${y * 100}% ${(1 - x - width) * 100}% ${(1 - y - height) * 100}% ${x * 100}%)`;

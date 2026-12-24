/** Width the radii are meant for. */
export const INK_WIDTH = 1000;

/** Blur that hides the JPEG blocks of an enlarged image. */
const SMOOTH_RADIUS = 1;
/** How far the surroundings of a pixel reach. */
const SURROUNDINGS_RADIUS = 20;
const PASSES = 3;

// Ink goes to what is darker than its surroundings, or simply dark. The steep slope keeps the
// edges clean at any size.
const SLOPE = 10;
const SURROUNDINGS_WEIGHT = 7.5;
const THRESHOLD = 0.5;

/** Box blur of `from` into `to` along the rows, with a running sum and the edges clamped. */
function blurRows(from: Float32Array, to: Float32Array, width: number, height: number, radius: number): void {
  const last = width - 1;
  const scale = 1 / (2 * radius + 1);
  for (let row = 0; row < width * height; row += width) {
    let sum = 0;
    for (let x = -radius; x <= radius; x += 1) sum += from[row + Math.min(last, Math.max(0, x))]!;
    for (let x = 0; x < width; x += 1) {
      to[row + x] = sum * scale;
      sum += from[row + Math.min(last, x + radius + 1)]! - from[row + Math.max(0, x - radius)]!;
    }
  }
}

/** The same down the columns, going row by row so that memory is read in order. */
function blurColumns(from: Float32Array, to: Float32Array, width: number, height: number, radius: number): void {
  const last = height - 1;
  const scale = 1 / (2 * radius + 1);
  const sums = new Float64Array(width);
  for (let y = -radius; y <= radius; y += 1) {
    const row = Math.min(last, Math.max(0, y)) * width;
    for (let x = 0; x < width; x += 1) sums[x]! += from[row + x]!;
  }
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    const entering = Math.min(last, y + radius + 1) * width;
    const leaving = Math.max(0, y - radius) * width;
    for (let x = 0; x < width; x += 1) {
      to[row + x] = sums[x]! * scale;
      sums[x]! += from[entering + x]! - from[leaving + x]!;
    }
  }
}

function blur(values: Float32Array, scratch: Float32Array, width: number, height: number, radius: number): void {
  for (let pass = 0; pass < PASSES; pass += 1) {
    blurRows(values, scratch, width, height, radius);
    blurColumns(scratch, values, width, height, radius);
  }
}

/**
 * The ink of an image printed in one colour: black, as opaque as the ink each pixel takes. `pixels`
 * and the result are RGBA; `exposure` brightens the image first.
 */
export function inkIn(pixels: ArrayLike<number>, width: number, height: number, exposure: number): Uint8ClampedArray {
  const size = width * height;
  const smooth = new Float32Array(size);
  for (let at = 0; at < size; at += 1) {
    const light = 0.3 * pixels[at * 4]! + 0.59 * pixels[at * 4 + 1]! + 0.11 * pixels[at * 4 + 2]!;
    smooth[at] = Math.min(1, (light / 255) * exposure);
  }
  const scratch = new Float32Array(size);
  blur(smooth, scratch, width, height, SMOOTH_RADIUS);
  const surroundings = smooth.slice();
  blur(surroundings, scratch, width, height, SURROUNDINGS_RADIUS);

  const ink = new Uint8ClampedArray(size * 4);
  for (let at = 0; at < size; at += 1) {
    // The clamped array keeps it between 0 and 255.
    ink[at * 4 + 3] = 255 * (1 - (SLOPE * smooth[at]! - SURROUNDINGS_WEIGHT * surroundings[at]! - THRESHOLD));
  }
  return ink;
}

import { useEffect, useState } from 'react';

/**
 * Colour that a cover would have on its spine: the one that fills most of it, favouring
 * the vivid ones. `pixels` is RGBA.
 */
export function pickTone(pixels: ArrayLike<number>): string {
  const buckets = new Map<number, { r: number; g: number; b: number; count: number }>();
  for (let at = 0; at + 3 < pixels.length; at += 4) {
    const [r, g, b] = [pixels[at]!, pixels[at + 1]!, pixels[at + 2]!];
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const bucket = buckets.get(key) ?? { r: 0, g: 0, b: 0, count: 0 };
    bucket.r += r;
    bucket.g += g;
    bucket.b += b;
    bucket.count += 1;
    buckets.set(key, bucket);
  }
  let best: [r: number, g: number, b: number] = [58, 58, 58];
  let bestScore = 0;
  for (const { r, g, b, count } of buckets.values()) {
    const colour: typeof best = [Math.round(r / count), Math.round(g / count), Math.round(b / count)];
    // Saturation times value, which is how far apart its channels are.
    const vividness = (Math.max(...colour) - Math.min(...colour)) / 255;
    const score = Math.sqrt(count) * (vividness + 0.12);
    if (score > bestScore) [best, bestScore] = [colour, score];
  }
  return `rgb(${best.join(' ')})`;
}

/** Whether dark letters read better than light ones on it. */
export function isLight(tone: string): boolean {
  const [r = 0, g = 0, b = 0] = (tone.match(/\d+/g) ?? []).map(Number);
  return 0.3 * r + 0.59 * g + 0.11 * b > 135;
}

/** Least contrast with the page colour that black ink needs to be seen on a paper. */
const MIN_CONTRAST = 3.5;
/** #0b0b0b, `--color-ground`. */
const GROUND: Rgb = [11, 11, 11];

type Rgb = [r: number, g: number, b: number];

/** Relative luminance, as WCAG defines it. */
function luminance(colour: Rgb): number {
  const [r, g, b] = colour.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const standsOut = (colour: Rgb, minContrast: number) =>
  (luminance(colour) + 0.05) / (luminance(GROUND) + 0.05) >= minContrast;

/** The colour at the smallest `amount`, from 0 to 1, that already stands out. */
function leastAmount(colour: (amount: number) => Rgb, minContrast: number): Rgb {
  let low = 0;
  let high = 1;
  for (let step = 0; step < 16; step += 1) {
    const middle = (low + high) / 2;
    if (standsOut(colour(middle), minContrast)) high = middle;
    else low = middle;
  }
  return colour(high);
}

/** Channels of `rgb(r g b)` or `#rrggbb`. */
function channelsOf(tone: string): number[] {
  const hex = /^#([0-9a-f]{6})$/i.exec(tone)?.[1];
  if (hex) return [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16));
  return (tone.match(/\d+/g) ?? []).map(Number);
}

/** Same hue as the tone, but light enough for black ink to stand out from it. */
export function paperOf(tone: string, minContrast = MIN_CONTRAST): string {
  const [r = 0, g = 0, b = 0] = channelsOf(tone);
  let paper: Rgb = [r, g, b];
  if (!standsOut(paper, minContrast)) {
    const most = 255 / Math.max(r, g, b, 1);
    const scaled = (amount: number) => paper.map((channel) => Math.round(channel * (1 + (most - 1) * amount))) as Rgb;
    const brightest = scaled(1);
    if (standsOut(brightest, minContrast)) paper = leastAmount(scaled, minContrast);
    else {
      paper = leastAmount(
        (amount) => brightest.map((channel) => Math.round(channel + (255 - channel) * amount)) as Rgb,
        minContrast,
      );
    }
  }
  return `rgb(${paper.join(' ')})`;
}

export interface Print {
  /** Colour the cover is printed over. */
  paper: string;
  /** Factor on the lightness of the cover, so that a dark one does not print as a black block. */
  exposure: number;
}

/** How to print a cover in one ink. `pixels` is RGBA. */
export function printOf(pixels: ArrayLike<number>): Print {
  let sum = 0;
  let count = 0;
  for (let at = 0; at + 3 < pixels.length; at += 4) {
    sum += (0.3 * pixels[at]! + 0.59 * pixels[at + 1]! + 0.11 * pixels[at + 2]!) / 255;
    count += 1;
  }
  const mean = count > 0 ? sum / count : 0;
  const exposure = Math.min(1.6, Math.max(1, 0.6 / Math.max(mean, 0.001)));
  return { paper: paperOf(pickTone(pixels)), exposure: Math.round(exposure * 100) / 100 };
}

const STORAGE_KEY = 'lector.cover-tones';
const MAX_STORED = 400;
let tones: Map<string, string> | null = null;
const pending = new Map<string, Promise<string | null>>();

function stored(): Map<string, string> {
  if (tones) return tones;
  try {
    tones = new Map(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as [string, string][]);
  } catch {
    tones = new Map();
  }
  return tones;
}

/** A few pixels of something taken as a 2:3 cover. Null without a 2D context. */
function pixelsOf(source: CanvasImageSource): Uint8ClampedArray | null {
  const canvas = document.createElement('canvas');
  canvas.width = 40;
  canvas.height = 60;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return context.getImageData(0, 0, canvas.width, canvas.height).data;
}

/** Tone of something already drawn or decoded. Null without a 2D context. */
export function toneOf(source: CanvasImageSource): string | null {
  const pixels = pixelsOf(source);
  return pixels && pickTone(pixels);
}

/** Like `printOf`, from an image. Null if it cannot be read (no 2D context, or a tainted canvas). */
export function printOfImage(source: CanvasImageSource): Print | null {
  try {
    const pixels = pixelsOf(source);
    return pixels && printOf(pixels);
  } catch {
    return null;
  }
}

async function readTone(cover: string): Promise<string | null> {
  try {
    const image = new Image();
    image.src = cover;
    await image.decode();
    const tone = toneOf(image);
    if (!tone) return null;
    const known = stored();
    known.set(cover, tone);
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...known].slice(-MAX_STORED)));
    return tone;
  } catch {
    return null; // Missing cover: the spine stays grey.
  }
}

/** Tone of a cover served by Suwayomi. Null until it is known; worked out once per device. */
export function useCoverTone(cover: string | null | undefined): string | null {
  const [known, setKnown] = useState(() => ({ cover, tone: cover ? (stored().get(cover) ?? null) : null }));
  // Choosing or undoing an own cover changes it while its spine is on screen.
  if (known.cover !== cover) setKnown({ cover, tone: cover ? (stored().get(cover) ?? null) : null });
  const tone = known.cover === cover ? known.tone : null;
  useEffect(() => {
    if (!cover || tone) return;
    let alive = true;
    const reading = pending.get(cover) ?? readTone(cover).finally(() => pending.delete(cover));
    pending.set(cover, reading);
    void reading.then((value) => {
      if (alive && value) setKnown({ cover, tone: value });
    });
    return () => {
      alive = false;
    };
  }, [cover, tone]);
  return tone;
}

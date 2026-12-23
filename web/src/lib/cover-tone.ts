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

/** Tone of something already drawn or decoded, taken as a 2:3 cover. Null without a 2D context. */
export function toneOf(source: CanvasImageSource): string | null {
  const canvas = document.createElement('canvas');
  canvas.width = 40;
  canvas.height = 60;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return pickTone(context.getImageData(0, 0, canvas.width, canvas.height).data);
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

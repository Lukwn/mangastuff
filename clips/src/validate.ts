import { HttpError } from './errors.ts';

export const MAX_BODY_BYTES = 6 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

const MAX_TEXT_LENGTH = 500;
const MAX_PAGES = 100_000;
const MAX_PIXELS = 20_000;
const AREA_TOLERANCE = 1e-6;

export type ImageFormat = 'webp' | 'jpg' | 'png';

export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What a client tells about a clipping, apart from the image itself. */
export interface ClipFields {
  mangaId: number;
  mangaTitle: string;
  chapterId: number;
  chapterName: string;
  /** 0-based. */
  page: number;
  pageCount: number;
  /** Fractions (0..1) of the page. */
  area: Area;
  /** Pixels of the cropped image. */
  width: number;
  height: number;
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function integer(value: unknown, name: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new HttpError(400, `Invalid ${name}`);
  }
  return value;
}

function text(value: unknown, name: string): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (trimmed === '' || trimmed.length > MAX_TEXT_LENGTH) throw new HttpError(400, `Invalid ${name}`);
  return trimmed;
}

function area(value: unknown): Area {
  if (!isObject(value)) throw new HttpError(400, 'Invalid area');
  const { x, y, width, height } = value;
  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    // Every comparison is false for NaN, so it is rejected too.
    !(x >= -AREA_TOLERANCE && y >= -AREA_TOLERANCE && width > 0 && height > 0) ||
    !(x + width <= 1 + AREA_TOLERANCE && y + height <= 1 + AREA_TOLERANCE)
  ) {
    throw new HttpError(400, 'Invalid area');
  }
  return { x: Math.max(0, x), y: Math.max(0, y), width: Math.min(1, width), height: Math.min(1, height) };
}

/** Picks and checks the known fields; anything else is dropped. */
export function parseClipFields(input: unknown): ClipFields {
  if (!isObject(input)) throw new HttpError(400, 'Expected a JSON object');
  const pageCount = integer(input.pageCount, 'pageCount', 1, MAX_PAGES);
  return {
    mangaId: integer(input.mangaId, 'mangaId', 0, Number.MAX_SAFE_INTEGER),
    mangaTitle: text(input.mangaTitle, 'mangaTitle'),
    chapterId: integer(input.chapterId, 'chapterId', 0, Number.MAX_SAFE_INTEGER),
    chapterName: text(input.chapterName, 'chapterName'),
    page: integer(input.page, 'page', 0, pageCount - 1),
    pageCount,
    area: area(input.area),
    width: integer(input.width, 'width', 1, MAX_PIXELS),
    height: integer(input.height, 'height', 1, MAX_PIXELS),
  };
}

/** The format according to the magic bytes: what the client claims does not matter. */
export function detectFormat(bytes: Buffer): ImageFormat | null {
  if (bytes.length >= 12 && bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') {
    return 'webp';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'png';
  return null;
}

export function parseImage(value: unknown, maxBytes = MAX_IMAGE_BYTES): { bytes: Buffer; format: ImageFormat } {
  if (typeof value !== 'string' || value === '') throw new HttpError(400, 'Invalid image');
  if (value.length > Math.ceil(maxBytes / 3) * 4) throw new HttpError(413, 'Image too large');
  const bytes = Buffer.from(value, 'base64');
  // Node skips whatever it does not understand: only the canonical encoding round-trips.
  if (bytes.toString('base64') !== value) throw new HttpError(400, 'Invalid base64');
  if (bytes.length > maxBytes) throw new HttpError(413, 'Image too large');
  const format = detectFormat(bytes);
  if (!format) throw new HttpError(400, 'Unsupported image type');
  return { bytes, format };
}

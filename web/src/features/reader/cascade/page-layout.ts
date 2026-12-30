import type { ImageSize } from '../image-preloader';
import type { CascadeWidthMode } from '../reader-settings';

/** A page this much taller than wide gives away a webtoon strip. */
const STRIP_PAGE_RATIO = 2.2;

/** Strips get sliced into images wider than tall too: those are not spreads. */
export function isStrip(sizes: Iterable<ImageSize>): boolean {
  for (const { width, height } of sizes) {
    if (height > STRIP_PAGE_RATIO * width) return true;
  }
  return false;
}

/**
 * Box of a page slot in the column. With a limited width, a double-page spread breaks out of
 * it: up to twice as wide, never past the window nor taller than it.
 */
export function pageBox({ width, height }: ImageSize, widthMode: CascadeWidthMode, strip: boolean) {
  const aspectRatio = `${width} / ${height}`;
  if (widthMode === 'max-width' && !strip && width > height) {
    // svh, not dvh: it must not change while a mobile browser bar collapses.
    return { aspectRatio, width: `max(100%, min(200%, 100cqw, calc(100svh * ${width / height})))`, maxWidth: 'none' };
  }
  return { aspectRatio, width: widthMode === 'original' ? `${width}px` : '100%', maxWidth: '100%' };
}

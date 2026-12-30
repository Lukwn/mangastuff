import type { ImageSize } from '../image-preloader';
import type { StepDelta } from '../reader-view';

// Android has the same rule in `WideZoom.kt`: change both.

/** A wide page is worth zooming into only if it gets clearly bigger. */
const MIN_GAIN = 1.25;

export interface HalfPageZoom {
  /** Scale over the page seen whole. */
  zoom: number;
  /** Pixels the centred, zoomed page moves to show one of its edges. */
  shift: number;
}

/** Zoom at which half of a wide page fills the view without being cut; null if the page is better left whole. */
export function halfPageZoom(view: ImageSize, page: ImageSize): HalfPageZoom | null {
  if (view.width <= 0 || view.height <= 0 || page.width <= 0 || page.height <= 0) return null;
  if (page.width <= page.height) return null;
  const whole = Math.min(view.width / page.width, view.height / page.height);
  const scale = Math.min(view.height / page.height, (2 * view.width) / page.width);
  if (scale < whole * MIN_GAIN) return null;
  return { zoom: scale / whole, shift: (page.width * scale - view.width) / 2 };
}

/** CSS transform (origin at the centre) showing a half; `side` is in reading order: -1 the first one, 1 the last. */
export function halfPageTransform({ zoom, shift }: HalfPageZoom, side: StepDelta, rtl: boolean): string {
  const atLeft = (side === 1) === rtl;
  return `translateX(${atLeft ? shift : -shift}px) scale(${zoom})`;
}

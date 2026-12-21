import type { TapZonesMode } from './reader-settings';
import { sideToDelta } from './reader-view';

export type TapAction = 'previous' | 'next' | 'menu';

/**
 * Screen split in thirds: left / right turn the page per reading direction (in RTL the
 * left third goes forward), the middle toggles the HUD. 'inverted' swaps the sides,
 * 'off' makes the whole screen toggle the HUD.
 */
export function resolveTapZone(clientX: number, width: number, mode: TapZonesMode, rtl: boolean): TapAction {
  if (mode === 'off' || width <= 0) return 'menu';
  const position = clientX / width;
  const side = position < 1 / 3 ? 'left' : position > 2 / 3 ? 'right' : null;
  if (side === null) return 'menu';
  const delta = sideToDelta(side, rtl) * (mode === 'inverted' ? -1 : 1);
  return delta > 0 ? 'next' : 'previous';
}

/** Taps on controls (buttons, links, inputs) are theirs, not tap zones. */
export function isControlTarget(target: EventTarget): boolean {
  return target instanceof Element && target.closest('button, a, input, select, label') !== null;
}

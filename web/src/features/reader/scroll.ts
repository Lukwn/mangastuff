/** Fraction of the viewport moved by "next/previous screen" (keys and tap zones). */
const SCREEN_STEP = 0.85;

export function scrollByScreen(direction: 1 | -1, animate = true): void {
  window.scrollBy({ top: direction * window.innerHeight * SCREEN_STEP, behavior: animate ? 'smooth' : 'auto' });
}

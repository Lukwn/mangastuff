import type { Rect } from './stage-layout';

const FLIGHT_MS = 760;
const LANDING_SIZE = 26;

/** The clipping leaves the page and lands on the button it was cut with (at the top edge). */
export function flyTo(picture: HTMLElement, from: Rect, button: Element | null): void {
  if (!button || !picture.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  picture.className = 'pointer-events-none fixed z-50 outline-3 outline-fg';
  Object.assign(picture.style, {
    left: `${from.left}px`,
    top: `${from.top}px`,
    width: `${from.width}px`,
    height: `${from.height}px`,
  });
  document.body.append(picture);
  const target = button.getBoundingClientRect();
  // The controls may still be sliding in: the button ends flush with the top edge.
  const dx = target.left + target.width / 2 - from.left - from.width / 2;
  const dy = target.height / 2 - from.top - from.height / 2;
  const scale = LANDING_SIZE / Math.max(from.width, from.height);
  const flight = picture.animate(
    [
      { transform: 'none' },
      { transform: 'scale(1.05) rotate(-2deg)', offset: 0.35 },
      { transform: `translate(${dx}px, ${dy}px) scale(${scale}) rotate(6deg)` },
    ],
    { duration: FLIGHT_MS, easing: 'cubic-bezier(0.5, 0, 0.2, 1)', fill: 'forwards' },
  );
  void flight.finished.finally(() => picture.remove());
}

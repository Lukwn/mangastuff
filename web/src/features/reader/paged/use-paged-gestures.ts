import { type MouseEvent, type PointerEvent, type RefObject, type WheelEvent, useEffect, useRef } from 'react';
import type { TapZonesMode } from '../reader-settings';
import { type StepDelta, sideToDelta } from '../reader-view';
import { isControlTarget, resolveTapZone } from '../tap-zones';

const SWIPE_MIN_PX = 50;
const SWIPE_MAX_MS = 600;
/** A swipe can end in a click on some browsers: ignore clicks right after one. */
const SWIPE_CLICK_GUARD_MS = 350;
const WHEEL_MIN_DELTA = 30;
const WHEEL_THROTTLE_MS = 400;
/** Remaining scroll (px) under which a page counts as fully seen. */
export const SCROLL_END_TOLERANCE_PX = 2;

interface PagedGestureOptions {
  containerRef: RefObject<HTMLElement | null>;
  rtl: boolean;
  tapZones: TapZonesMode;
  /** Off when the page scrolls sideways itself (fit height / original). */
  swipeEnabled: boolean;
  turn: (delta: StepDelta) => void;
  onToggleChrome: () => void;
}

/** Remaining scroll of a container in the given vertical direction. */
export function remainingScroll(container: HTMLElement, delta: StepDelta): number {
  // A zoomed page is clipped: it still measures larger than the view, but cannot scroll.
  if (container.dataset.zoomed !== undefined) return 0;
  return delta > 0 ? container.scrollHeight - container.clientHeight - container.scrollTop : container.scrollTop;
}

/**
 * Pointer input of the paged reader: tap zones, horizontal swipes (touch / pen) and the
 * mouse wheel, which turns the page once the page itself cannot scroll further.
 */
export function usePagedGestures(options: PagedGestureOptions) {
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  const lastSwipeAt = useRef(0);
  const swipeStart = useRef<{ x: number; y: number; time: number } | null>(null);
  const lastWheelAt = useRef(0);

  const onClick = (event: MouseEvent<HTMLElement>) => {
    if (isControlTarget(event.target)) return;
    if (performance.now() - lastSwipeAt.current < SWIPE_CLICK_GUARD_MS) return;
    const { rtl, tapZones, turn, onToggleChrome } = optionsRef.current;
    const action = resolveTapZone(event.clientX, window.innerWidth, tapZones, rtl);
    if (action === 'menu') onToggleChrome();
    else turn(action === 'next' ? 1 : -1);
  };

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    swipeStart.current =
      optionsRef.current.swipeEnabled && event.pointerType !== 'mouse'
        ? { x: event.clientX, y: event.clientY, time: performance.now() }
        : null;
  };

  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (performance.now() - start.time > SWIPE_MAX_MS) return;
    lastSwipeAt.current = performance.now();
    // Finger moving left brings in what lies to the right.
    const { rtl, turn } = optionsRef.current;
    turn(sideToDelta(dx < 0 ? 'right' : 'left', rtl));
  };

  const onPointerCancel = () => {
    swipeStart.current = null;
  };

  const onWheel = (event: WheelEvent<HTMLElement>) => {
    if (Math.abs(event.deltaY) < WHEEL_MIN_DELTA || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    const container = optionsRef.current.containerRef.current;
    if (!container) return;
    const delta: StepDelta = event.deltaY > 0 ? 1 : -1;
    if (remainingScroll(container, delta) > SCROLL_END_TOLERANCE_PX) return;
    const now = performance.now();
    if (now - lastWheelAt.current < WHEEL_THROTTLE_MS) return;
    lastWheelAt.current = now;
    optionsRef.current.turn(delta);
  };

  return { onClick, onPointerDown, onPointerUp, onPointerCancel, onWheel };
}

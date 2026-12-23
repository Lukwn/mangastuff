import { useEffect, useRef } from 'react';
import { isControlTarget } from '../tap-zones';
import type { Point } from './clip-area';

const LONG_PRESS_MS = 450;
const MOVE_TOLERANCE_PX = 8;
/** The click of a released long press arrives right after it. */
const CLICK_AFTER_RELEASE_MS = 400;

/**
 * Holding a finger or the mouse still on a page. The press is then taken away from the reading
 * view: no page turn, no controls, no image menu.
 */
export function useLongPress(onLongPress: (point: Point) => void) {
  const handler = useRef(onLongPress);
  useEffect(() => {
    handler.current = onLongPress;
  });

  useEffect(() => {
    let timer: number | undefined;
    let press: { id: number; x: number; y: number; target: Element; fired: boolean } | null = null;
    let swallowUntil = 0;
    let touch = false;

    const block = (event: Event) => {
      if (press?.fired && event.cancelable) event.preventDefault();
    };
    const cancel = () => {
      window.clearTimeout(timer);
      // A fired press stays until the finger is lifted.
      if (press && !press.fired) release();
    };
    const release = () => {
      window.clearTimeout(timer);
      press?.target.removeEventListener('touchmove', block);
      press = null;
    };

    const onPointerDown = (event: PointerEvent) => {
      swallowUntil = 0;
      if (press && event.pointerId !== press.id && !press.fired) return release(); // a second finger
      release();
      touch = event.pointerType !== 'mouse';
      const target = event.target instanceof Element ? event.target : null;
      if (!event.isPrimary || event.button !== 0 || !target || isControlTarget(target)) return;
      const page = target.closest('[data-page-index]');
      if (!page || !(page.matches('img') || page.querySelector('img'))) return;
      press = { id: event.pointerId, x: event.clientX, y: event.clientY, target, fired: false };
      if (touch) target.addEventListener('touchmove', block, { passive: false });
      timer = window.setTimeout(() => {
        if (!press) return;
        press.fired = true;
        swallowUntil = Infinity;
        handler.current({ x: press.x, y: press.y });
      }, LONG_PRESS_MS);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerId !== press?.id || press.fired) return;
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > MOVE_TOLERANCE_PX) release();
    };
    const onPointerEnd = (event: PointerEvent) => {
      if (event.pointerId !== press?.id) return;
      if (press.fired) {
        event.stopPropagation(); // or a slow drag would still count as a swipe
        swallowUntil = performance.now() + CLICK_AFTER_RELEASE_MS;
      }
      release();
    };
    const onClick = (event: MouseEvent) => {
      if (performance.now() >= swallowUntil) return;
      swallowUntil = 0;
      event.preventDefault();
      event.stopPropagation();
    };
    const onContextMenu = (event: MouseEvent) => {
      if (touch && (press || swallowUntil > performance.now())) event.preventDefault();
    };

    const listeners = [
      ['pointerdown', onPointerDown],
      ['pointermove', onPointerMove],
      ['pointerup', onPointerEnd],
      ['pointercancel', onPointerEnd],
      ['click', onClick],
      ['contextmenu', onContextMenu],
      ['scroll', cancel],
    ] as const;
    for (const [type, listener] of listeners) window.addEventListener(type, listener as EventListener, true);
    return () => {
      release();
      for (const [type, listener] of listeners) window.removeEventListener(type, listener as EventListener, true);
    };
  }, []);
}

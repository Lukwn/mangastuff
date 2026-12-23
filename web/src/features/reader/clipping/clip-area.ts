import type { Area } from '../../clips/clips-api';

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

// Android has the same in `ClipArea.kt`: change both.

/** Which edges of an area a handle moves. */
export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export const HANDLES: readonly Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export const WHOLE_PAGE: Area = { x: 0, y: 0, width: 1, height: 1 };

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

export function clampPoint({ x, y }: Point, bounds: Area = WHOLE_PAGE): Point {
  return { x: clamp(x, bounds.x, bounds.x + bounds.width), y: clamp(y, bounds.y, bounds.y + bounds.height) };
}

export function contains(area: Area, { x, y }: Point): boolean {
  return x >= area.x && x <= area.x + area.width && y >= area.y && y <= area.y + area.height;
}

/** A finger aiming at a panel often lands on the gutter next to it. */
const REACH = 0.04;

/**
 * The smallest panel under a point (panels can sit inside one another), or the closest one
 * within reach.
 */
export function panelAt(panels: readonly Area[], point: Point): Area | undefined {
  let best: Area | undefined;
  for (const panel of panels) {
    if (contains(panel, point) && (!best || panel.width * panel.height < best.width * best.height)) best = panel;
  }
  if (best) return best;
  let closest = REACH;
  for (const panel of panels) {
    const edge = clampPoint(point, panel);
    const distance = Math.hypot(point.x - edge.x, point.y - edge.y);
    if (distance <= closest) {
      closest = distance;
      best = panel;
    }
  }
  return best;
}

/** The rectangle dragged from one point to another, at least `min` and inside `bounds`. */
export function drawArea(from: Point, to: Point, min: Size, bounds: Area = WHOLE_PAGE): Area {
  const a = clampPoint(from, bounds);
  const b = clampPoint(to, bounds);
  const width = Math.min(Math.max(Math.abs(b.x - a.x), min.width), bounds.width);
  const height = Math.min(Math.max(Math.abs(b.y - a.y), min.height), bounds.height);
  return {
    x: clamp(Math.min(a.x, b.x), bounds.x, bounds.x + bounds.width - width),
    y: clamp(Math.min(a.y, b.y), bounds.y, bounds.y + bounds.height - height),
    width,
    height,
  };
}

export function moveArea(area: Area, dx: number, dy: number, bounds: Area = WHOLE_PAGE): Area {
  return {
    ...area,
    x: clamp(area.x + dx, bounds.x, Math.max(bounds.x, bounds.x + bounds.width - area.width)),
    y: clamp(area.y + dy, bounds.y, Math.max(bounds.y, bounds.y + bounds.height - area.height)),
  };
}

export function resizeArea(area: Area, handle: Handle, to: Point, min: Size, bounds: Area = WHOLE_PAGE): Area {
  const point = clampPoint(to, bounds);
  let left = area.x;
  let top = area.y;
  let right = area.x + area.width;
  let bottom = area.y + area.height;
  if (handle.includes('w')) left = Math.max(bounds.x, Math.min(point.x, right - min.width));
  if (handle.includes('e')) right = Math.min(bounds.x + bounds.width, Math.max(point.x, left + min.width));
  if (handle.includes('n')) top = Math.max(bounds.y, Math.min(point.y, bottom - min.height));
  if (handle.includes('s')) bottom = Math.min(bounds.y + bounds.height, Math.max(point.y, top + min.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

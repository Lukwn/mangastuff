import type { Area } from '../../clips/clips-api';
import type { Size } from './clip-area';

// Android has the same in `StageLayout.kt`: change both.

/** A rectangle on screen, in CSS pixels. */
export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Taller than this (height / width), a cascade page is a webtoon strip. */
const STRIP_RATIO = 2.2;
/** Around what is visible of a strip, this much of the viewport is also analysed. */
const STRIP_MARGIN = 0.5;
const PADDING = 16;
const SIDE_PADDING = 8;

/** A page on screen, as the reading view draws it. */
export interface SourcePage {
  /** Where the whole picture is, or would be (not its letterbox). */
  rect: Rect;
  natural: Size;
  /** The part of the page that is shown: `WHOLE_PAGE` unless its margins are trimmed. */
  trim: Area;
  /** Scrolled continuously: a tall one stays where it is. */
  cascade: boolean;
}

export interface Placement<T extends SourcePage> {
  page: T;
  /** Where the overlay draws it. */
  to: Rect;
  /** Part of the page that is analysed and can be selected. */
  bounds: Area;
  /** What «the whole page» means here: all of it, or what was visible of a strip. */
  whole: Area;
  strip: boolean;
}

/** Where the shown part of a page is. */
export function shownRect({ rect, trim }: SourcePage): Rect {
  return {
    left: rect.left + trim.x * rect.width,
    top: rect.top + trim.y * rect.height,
    width: trim.width * rect.width,
    height: trim.height * rect.height,
  };
}

const isStrip = (page: SourcePage) => page.cascade && page.natural.height / page.natural.width > STRIP_RATIO;

export function visibleSurface({ left, top, width, height }: Rect, viewport: Size): number {
  const across = Math.min(left + width, viewport.width) - Math.max(left, 0);
  const down = Math.min(top + height, viewport.height) - Math.max(top, 0);
  return Math.max(0, across) * Math.max(0, down);
}

/**
 * Where a picture with `object-fit: contain` actually is inside its box. `position` is the
 * computed `object-position` («100% 50%» for a page leaning on the gutter).
 */
export function containedRect(box: Rect, natural: Size, position: string): Rect {
  const scale = Math.min(box.width / natural.width, box.height / natural.height);
  const width = natural.width * scale;
  const height = natural.height * scale;
  const [x = 0.5, y = 0.5] = position.split(' ').map((part) => (part.endsWith('%') ? parseFloat(part) / 100 : 0.5));
  return { left: box.left + (box.width - width) * x, top: box.top + (box.height - height) * y, width, height };
}

/** The visible part of a strip, plus `margin` viewports on each side. */
function visiblePart(rect: Rect, viewport: Size, margin: number): Area {
  const from = Math.max(0, -rect.top - viewport.height * margin) / rect.height;
  const to = Math.min(rect.height, viewport.height * (1 + margin) - rect.top) / rect.height;
  return { x: 0, y: from, width: 1, height: Math.max(0, to - from) };
}

/**
 * Pages are fitted whole inside `stage`, keeping their places relative to each other (in
 * cascade, only the one that fills most of the screen). Strips stay where they are.
 */
export function placePages<T extends SourcePage>(pages: readonly T[], stage: Rect, viewport: Size): Placement<T>[] {
  const surface = (page: T) => visibleSurface(shownRect(page), viewport);
  const visible = pages.filter((page) => surface(page) > 0);
  const main = [...visible].sort((a, b) => surface(b) - surface(a))[0];
  if (!main) return [];

  if (isStrip(main)) {
    return visible.map((page) => ({
      page,
      to: page.rect,
      bounds: visiblePart(page.rect, viewport, STRIP_MARGIN),
      whole: visiblePart(page.rect, viewport, 0),
      strip: true,
    }));
  }

  const chosen = main.cascade ? [main] : visible;
  const shown = chosen.map(shownRect);
  const left = Math.min(...shown.map((rect) => rect.left));
  const top = Math.min(...shown.map((rect) => rect.top));
  const width = Math.max(...shown.map((rect) => rect.left + rect.width)) - left;
  const height = Math.max(...shown.map((rect) => rect.top + rect.height)) - top;
  const scale = Math.min(1, (stage.width - 2 * SIDE_PADDING) / width, (stage.height - 2 * PADDING) / height);
  const x = stage.left + (stage.width - width * scale) / 2;
  const y = stage.top + (stage.height - height * scale) / 2;
  return chosen.map((page) => ({
    page,
    to: {
      left: x + (page.rect.left - left) * scale,
      top: y + (page.rect.top - top) * scale,
      width: page.rect.width * scale,
      height: page.rect.height * scale,
    },
    bounds: page.trim,
    whole: page.trim,
    strip: false,
  }));
}

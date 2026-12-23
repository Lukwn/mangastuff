// How a picture is framed as a 2:3 cover. Pure, so that the preview and the export agree.

// Android has the same in ui/covers/Framing.kt: change both together.
export interface Size {
  width: number;
  height: number;
}

export interface Framing {
  /** 1 = as much of the picture as a 2:3 frame holds. */
  zoom: number;
  /** Where the frame sits in what is left over of the picture, from 0 to 1. */
  x: number;
  y: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;
export const CENTRED: Framing = { zoom: 1, x: 0.5, y: 0.5 };

/** The largest cover kept: 1000 × 1500, in units of 2 × 3 pixels. */
const MAX_UNITS = 500;

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));

export function zoomTo(framing: Framing, zoom: number): Framing {
  return { ...framing, zoom: clamp(zoom, MIN_ZOOM, MAX_ZOOM) };
}

/** The part of the picture inside the frame, in its own pixels. */
export function sourceRect(image: Size, { zoom, x, y }: Framing): Size & { x: number; y: number } {
  const width = Math.min(image.width, (image.height * 2) / 3) / zoom;
  const height = width * 1.5;
  return { x: (image.width - width) * x, y: (image.height - height) * y, width, height };
}

/**
 * The framing after dragging the picture `dx`, `dy` pixels of a frame `frameWidth` wide. An axis
 * with nothing left over does not move.
 */
export function drag(framing: Framing, image: Size, dx: number, dy: number, frameWidth: number): Framing {
  const rect = sourceRect(image, framing);
  const scale = rect.width / frameWidth;
  const moved = (position: number, delta: number, room: number) =>
    room > 0.5 ? clamp(position - (delta * scale) / room) : position;
  return {
    ...framing,
    x: moved(framing.x, dx, image.width - rect.width),
    y: moved(framing.y, dy, image.height - rect.height),
  };
}

/** Size of the cover to keep: 2:3, never larger than what is framed. */
export function exportSize(image: Size, framing: Framing): Size {
  const { width, height } = sourceRect(image, framing);
  const units = Math.max(1, Math.min(MAX_UNITS, Math.floor(Math.min(width / 2, height / 3) + 1e-6)));
  return { width: units * 2, height: units * 3 };
}

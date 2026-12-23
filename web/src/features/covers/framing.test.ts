import { describe, expect, it } from 'vitest';
import { CENTRED, drag, exportSize, sourceRect, zoomTo } from './framing';

const wide = { width: 3000, height: 1500 };
const tall = { width: 600, height: 1800 };

describe('framing', () => {
  it('covers the frame, centred', () => {
    expect(sourceRect(wide, CENTRED)).toEqual({ x: 1000, y: 0, width: 1000, height: 1500 });
    expect(sourceRect(tall, CENTRED)).toEqual({ x: 0, y: 450, width: 600, height: 900 });
  });

  it('zooms within its limits', () => {
    expect(sourceRect(wide, zoomTo(CENTRED, 2))).toEqual({ x: 1250, y: 375, width: 500, height: 750 });
    expect(zoomTo(CENTRED, 0.2).zoom).toBe(1);
    expect(zoomTo(CENTRED, 9).zoom).toBe(3);
  });

  it('drags the picture without leaving it, and not along an axis that fits', () => {
    // The frame is 200 px wide and shows 1000: a pixel of it is five of the picture.
    expect(drag(CENTRED, wide, 100, 50, 200)).toEqual({ zoom: 1, x: 0.25, y: 0.5 });
    expect(drag(CENTRED, wide, 10_000, 0, 200).x).toBe(0);
    expect(drag(CENTRED, wide, -10_000, 0, 200).x).toBe(1);
  });

  it('keeps up to 1000 x 1500, never enlarging what is framed', () => {
    expect(exportSize(wide, CENTRED)).toEqual({ width: 1000, height: 1500 });
    expect(exportSize({ width: 4000, height: 6000 }, CENTRED)).toEqual({ width: 1000, height: 1500 });
    expect(exportSize(tall, CENTRED)).toEqual({ width: 600, height: 900 });
    expect(exportSize(tall, zoomTo(CENTRED, 3))).toEqual({ width: 200, height: 300 });
  });
});

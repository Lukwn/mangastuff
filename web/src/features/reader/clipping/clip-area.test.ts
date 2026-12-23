import { describe, expect, it } from 'vitest';
import { drawArea, moveArea, panelAt, resizeArea } from './clip-area';
import { containedRect, placePages, shownRect } from './stage-layout';

const min = { width: 0.04, height: 0.03 };
const area = { x: 0.2, y: 0.2, width: 0.4, height: 0.4 };
const near = (value: object) =>
  Object.fromEntries(Object.entries(value).map(([key, number]) => [key, Math.round((number as number) * 1000) / 1000]));

describe('clip area', () => {
  it('picks the smallest panel under a point', () => {
    const big = { x: 0, y: 0, width: 1, height: 1 };
    expect(panelAt([big, area], { x: 0.3, y: 0.3 })).toBe(area);
    expect(panelAt([big, area], { x: 0.9, y: 0.9 })).toBe(big);
    expect(panelAt([area], { x: 0.9, y: 0.9 })).toBeUndefined();
  });

  it('picks the closest panel from the gutter', () => {
    const right = { x: 0.63, y: 0.2, width: 0.3, height: 0.4 };
    expect(panelAt([area, right], { x: 0.605, y: 0.3 })).toBe(area);
    expect(panelAt([area, right], { x: 0.625, y: 0.3 })).toBe(right);
    expect(panelAt([area, right], { x: 0.4, y: 0.7 })).toBeUndefined();
  });

  it('draws in any direction, inside the page', () => {
    expect(near(drawArea({ x: 0.8, y: 0.9 }, { x: -0.5, y: 0.4 }, min))).toEqual({ x: 0, y: 0.4, width: 0.8, height: 0.5 });
  });

  it('keeps a minimum size at the edge', () => {
    expect(near(drawArea({ x: 1, y: 1 }, { x: 1, y: 1 }, min))).toEqual({ x: 0.96, y: 0.97, width: 0.04, height: 0.03 });
  });

  it('moves without leaving its bounds', () => {
    expect(near(moveArea(area, 1, -1))).toEqual({ x: 0.6, y: 0, width: 0.4, height: 0.4 });
  });

  it('resizes the edges of its handle and does not cross them over', () => {
    expect(near(resizeArea(area, 'se', { x: 0.9, y: 0.7 }, min))).toEqual({ x: 0.2, y: 0.2, width: 0.7, height: 0.5 });
    expect(near(resizeArea(area, 'w', { x: 0.9, y: 0 }, min))).toEqual({ x: 0.56, y: 0.2, width: 0.04, height: 0.4 });
  });
});

describe('stage layout', () => {
  const viewport = { width: 400, height: 800 };
  const stage = { left: 0, top: 0, width: 400, height: 700 };
  const natural = { width: 800, height: 1200 };
  const trim = { x: 0, y: 0, width: 1, height: 1 };

  it('finds the picture inside its letterbox', () => {
    expect(containedRect({ left: 0, top: 0, width: 500, height: 600 }, natural, '100% 50%')).toEqual({
      left: 100,
      top: 0,
      width: 400,
      height: 600,
    });
  });

  it('fits only the most visible page of the cascade', () => {
    const pages = [
      { rect: { left: 0, top: -500, width: 400, height: 600 }, natural, trim, cascade: true },
      { rect: { left: 0, top: 100, width: 400, height: 600 }, natural, trim, cascade: true },
    ];
    const placed = placePages(pages, stage, viewport);
    expect(placed.map((item) => item.page)).toEqual([pages[1]]);
    expect(placed[0]!.to).toEqual({ left: 8 + 0, top: 62, width: 384, height: 576 });
  });

  it('keeps both pages of a spread together', () => {
    const rect = (left: number) => ({ left, top: 250, width: 200, height: 300 });
    const placed = placePages([0, 200].map((left) => ({ rect: rect(left), natural, trim, cascade: false })), stage, viewport);
    expect(placed[0]!.to.left + placed[0]!.to.width).toBeCloseTo(placed[1]!.to.left);
  });

  it('fits a trimmed page by its shown part, keeping the whole page to measure on', () => {
    const shown = { x: 0.1, y: 0.05, width: 0.8, height: 0.9 };
    const page = { rect: { left: -50, top: 100, width: 500, height: 750 }, natural, trim: shown, cascade: false };
    expect(shownRect(page)).toEqual({ left: 0, top: 137.5, width: 400, height: 675 });
    const [placed] = placePages([page], stage, viewport);
    const fitted = shownRect({ ...page, rect: placed!.to });
    expect(fitted.width).toBeCloseTo(384);
    expect(fitted.left).toBeCloseTo(8);
    expect(placed!.to.left).toBeLessThan(fitted.left);
    expect(placed!.bounds).toBe(shown);
    expect(placed!.whole).toBe(shown);
  });

  it('leaves a strip where it is and only reads around what is visible', () => {
    const strip = { rect: { left: 0, top: -4000, width: 400, height: 10000 }, natural: { width: 800, height: 20000 }, trim, cascade: true };
    const [placed] = placePages([strip], stage, viewport);
    expect(placed!.to).toEqual(strip.rect);
    expect(near(placed!.whole)).toEqual({ x: 0, y: 0.4, width: 1, height: 0.08 });
    expect(near(placed!.bounds)).toEqual({ x: 0, y: 0.36, width: 1, height: 0.16 });
  });
});

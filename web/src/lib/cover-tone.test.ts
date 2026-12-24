import { describe, expect, it } from 'vitest';
import { isLight, paperOf, pickTone, printOf } from './cover-tone';

const pixels = (...groups: [count: number, r: number, g: number, b: number][]) =>
  groups.flatMap(([count, r, g, b]) => Array.from({ length: count }, () => [r, g, b, 255]).flat());

describe('pickTone', () => {
  it('prefers a vivid colour to a larger plain one', () => {
    expect(pickTone(pixels([60, 250, 250, 250], [30, 210, 20, 20]))).toBe('rgb(210 20 20)');
  });

  it('settles for a plain colour when there is nothing else', () => {
    expect(pickTone(pixels([90, 240, 240, 240], [5, 20, 20, 20]))).toBe('rgb(240 240 240)');
  });
});

describe('isLight', () => {
  it('tells apart what needs dark letters', () => {
    expect(isLight('rgb(255 210 31)')).toBe(true);
    expect(isLight('rgb(120 20 20)')).toBe(false);
  });
});

/** WCAG contrast with the page, #0b0b0b. */
function contrast(colour: string): number {
  const luminance = (channels: number[]) => {
    const [r = 0, g = 0, b = 0] = channels.map((channel) => {
      const value = channel / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  return (luminance(colour.match(/\d+/g)!.map(Number)) + 0.05) / (luminance([11, 11, 11]) + 0.05);
}

describe('paperOf', () => {
  it('lightens a dark tone, keeping its hue', () => {
    const paper = paperOf('rgb(10 48 145)');
    const [r = 0, g = 0, b = 0] = paper.match(/\d+/g)!.map(Number);
    expect(b).toBeGreaterThan(145);
    expect(b).toBeGreaterThan(Math.max(r, g));
    expect(contrast(paper)).toBeGreaterThanOrEqual(3.5);
  });

  it('lightens a near black one too', () => {
    expect(contrast(paperOf('rgb(3 3 3)'))).toBeGreaterThanOrEqual(3.5);
    expect(contrast(paperOf('rgb(0 0 0)'))).toBeGreaterThanOrEqual(3.5);
  });

  it('takes hexadecimal colours and asks for more contrast when told to', () => {
    expect(paperOf('#ffd21f')).toBe('rgb(255 210 31)');
    expect(contrast(paperOf('#0a3091', 4.5))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(paperOf('#000000', 4.5))).toBeGreaterThanOrEqual(4.5);
  });

  it('leaves a light one as it is', () => {
    expect(paperOf('rgb(255 210 31)')).toBe('rgb(255 210 31)');
  });
});

describe('printOf', () => {
  it('exposes dark covers more, within limits', () => {
    expect(printOf(pixels([10, 10, 10, 10])).exposure).toBe(1.6);
    expect(printOf(pixels([10, 250, 250, 250])).exposure).toBe(1);
    expect(printOf(pixels([10, 102, 102, 102])).exposure).toBe(1.5);
  });
});

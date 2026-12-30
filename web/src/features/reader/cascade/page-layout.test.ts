import { describe, expect, it } from 'vitest';
import { isStrip, pageBox } from './page-layout';

const PAGE = { width: 1000, height: 1420 };
const SPREAD = { width: 2000, height: 1000 };
const COLUMN = { width: '100%', maxWidth: '100%' };

describe('isStrip', () => {
  it('knows a strip by a very tall page', () => {
    expect(isStrip([PAGE, SPREAD])).toBe(false);
    expect(isStrip([{ width: 800, height: 600 }, { width: 800, height: 3000 }])).toBe(true);
  });
});

describe('pageBox', () => {
  it('lets a spread out of a limited column', () => {
    expect(pageBox(SPREAD, 'max-width', false)).toEqual({
      aspectRatio: '2000 / 1000',
      width: 'max(100%, min(200%, 100cqw, calc(100svh * 2)))',
      maxWidth: 'none',
    });
  });

  it('keeps tall pages and webtoon slices in the column', () => {
    expect(pageBox(PAGE, 'max-width', false)).toMatchObject(COLUMN);
    expect(pageBox(SPREAD, 'max-width', true)).toMatchObject(COLUMN);
  });

  it('leaves the other modes as they are', () => {
    expect(pageBox(SPREAD, 'fit-width', false)).toMatchObject(COLUMN);
    expect(pageBox(SPREAD, 'original', false)).toMatchObject({ width: '2000px', maxWidth: '100%' });
  });
});

import { describe, expect, it } from 'vitest';
import { textWidth, titleSize, widthInLines } from './title-size';

describe('widthInLines', () => {
  it('splits the words as evenly as it can', () => {
    expect(widthInLines([1, 1, 1, 1], 2)).toBeCloseTo(2.13);
    expect(widthInLines([3, 1, 1], 2)).toBeCloseTo(3);
  });

  it('never gets narrower than the longest word', () => {
    expect(widthInLines([1, 5, 1], 5)).toBe(5);
  });

  it('is a single line when there is nothing to split', () => {
    expect(widthInLines([2], 3)).toBe(2);
  });
});

describe('titleSize', () => {
  it('offers one size per number of lines', () => {
    expect(titleSize('Vagabond').match(/--title-h/g)).toHaveLength(1);
    expect(titleSize('Vinland Saga').match(/--title-h/g)).toHaveLength(2);
    expect(titleSize('The Beginning After the End of Every Other Thing').match(/--title-h/g)).toHaveLength(5);
  });

  it('gives Japanese letters the room of another font', () => {
    expect(textWidth('バガボンド')).toBe(5);
  });
});

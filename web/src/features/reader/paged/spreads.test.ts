import { describe, expect, it } from 'vitest';
import { buildSpreads, spreadIndexOf } from './spreads';

const none = () => false;

describe('buildSpreads', () => {
  it('shows one page at a time in single mode', () => {
    expect(buildSpreads(3, none, { double: false, coverOffset: true })).toEqual([[0], [1], [2]]);
  });

  it('pairs pages, with or without the cover alone', () => {
    expect(buildSpreads(5, none, { double: true, coverOffset: true })).toEqual([[0], [1, 2], [3, 4]]);
    expect(buildSpreads(5, none, { double: true, coverOffset: false })).toEqual([[0, 1], [2, 3], [4]]);
  });

  it('never pairs a wide page', () => {
    const wide = (index: number) => index === 3;
    expect(buildSpreads(7, wide, { double: true, coverOffset: true })).toEqual([[0], [1, 2], [3], [4, 5], [6]]);
    // The page before a wide one stays alone instead of being paired with it.
    expect(buildSpreads(5, (index) => index === 2, { double: true, coverOffset: true })).toEqual([[0], [1], [2], [3, 4]]);
  });

  it('includes every page exactly once', () => {
    for (let count = 0; count < 12; count++) {
      const pages = buildSpreads(count, (index) => index % 5 === 2, { double: true, coverOffset: true }).flat();
      expect(pages).toEqual(Array.from({ length: count }, (_, index) => index));
    }
  });
});

describe('spreadIndexOf', () => {
  const spreads = buildSpreads(6, none, { double: true, coverOffset: true }); // [0] [1,2] [3,4] [5]

  it('finds the spread of any of its pages', () => {
    expect([0, 1, 2, 3, 4, 5].map((page) => spreadIndexOf(spreads, page))).toEqual([0, 1, 1, 2, 2, 3]);
  });

  it('clamps pages out of range', () => {
    expect(spreadIndexOf(spreads, 99)).toBe(3);
    expect(spreadIndexOf([], 0)).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';
import { finishDate } from './reading-pace';

const now = new Date(2026, 11, 22, 12);
const chapters = (readPerDay: number, days: number, left: number) => [
  ...Array.from({ length: readPerDay * days }, (_, index) => ({
    isRead: true,
    lastReadAt: String(now.getTime() / 1000 - Math.floor(index / readPerDay) * 86_400 - 3600),
  })),
  ...Array.from({ length: left }, () => ({ isRead: false, lastReadAt: '0' })),
];

describe('finishDate', () => {
  it('names the month', () => {
    expect(finishDate(chapters(2, 20, 267), now)).toBe('en abril');
    expect(finishDate(chapters(2, 20, 12), now)).toBe('en 6 días');
    expect(finishDate(chapters(2, 20, 16), now)).toBe('este mes');
  });

  it('gives the year when it is far away', () => {
    expect(finishDate(chapters(1, 10, 400), now)).toBe('en diciembre de 2027');
    expect(finishDate(chapters(1, 10, 900), now)).toBe('en 2029');
  });

  it('says nothing without a pace or with nothing left', () => {
    expect(finishDate(chapters(1, 2, 50), now)).toBeNull();
    expect(finishDate(chapters(2, 10, 1), now)).toBeNull();
  });
});

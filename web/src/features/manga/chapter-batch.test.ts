import { describe, expect, it } from 'vitest';
import { BATCH_META, batchSize, isGathered, isGathering } from './chapter-batch';

const meta = (value: string) => [{ key: BATCH_META, value }];
const manga = (unreadCount: number, fetchedAt: number, lastReadAt: number | null, value = '5') => ({
  status: 'ONGOING',
  unreadCount,
  meta: meta(value),
  firstUnreadChapter: unreadCount > 0 ? { fetchedAt: String(fetchedAt) } : null,
  lastReadChapter: lastReadAt === null ? null : { lastReadAt: String(lastReadAt) },
});

describe('batchSize', () => {
  it('accepts integers from 2 to 99; anything else is off', () => {
    expect(['2', '5', '99'].map((value) => batchSize(meta(value)))).toEqual([2, 5, 99]);
    expect(['', '0', '1', '100', '2.5', '-3', 'x'].map((value) => batchSize(meta(value)))).toEqual(Array(7).fill(0));
    expect(batchSize([])).toBe(0);
  });
});

describe('isGathering / isGathered', () => {
  it('waits for what arrived once up to date', () => {
    expect(isGathering(manga(3, 200, 100))).toBe(true);
    expect(isGathering(manga(3, 200, null))).toBe(true);
    expect(isGathered(manga(3, 200, 100))).toBe(false);
  });

  it('is done with enough chapters', () => {
    expect(isGathering(manga(5, 200, 100))).toBe(false);
    expect(isGathered(manga(5, 200, 100))).toBe(true);
  });

  it('leaves alone a batch halfway through, an up to date series and an off one', () => {
    expect(isGathering(manga(3, 100, 200))).toBe(false);
    expect(isGathering(manga(0, 200, 100))).toBe(false);
    expect(isGathering(manga(3, 200, 100, ''))).toBe(false);
    expect(isGathered(manga(30, 200, 100, ''))).toBe(false);
  });

  it('does not hold back the last chapters of a series that has ended', () => {
    expect(isGathering({ ...manga(3, 200, 100), status: 'COMPLETED' })).toBe(false);
  });
});

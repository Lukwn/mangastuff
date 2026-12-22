import { describe, expect, it } from 'vitest';
import { relativeDay } from './relative-day';

describe('relativeDay', () => {
  const now = new Date(2026, 11, 22, 0, 30);
  const ago = (days: number, hour = 12) => new Date(2026, 11, 22 - days, hour).getTime();

  it('counts calendar days, not 24-hour periods', () => {
    expect(relativeDay(ago(0, 0), now)).toBe('hoy');
    expect(relativeDay(ago(1, 23), now)).toBe('ayer');
    expect(relativeDay(ago(5), now)).toBe('hace 5 días');
  });

  it('switches to months and years', () => {
    expect(relativeDay(ago(61), now)).toBe('hace 2 meses');
    expect(relativeDay(ago(800), now)).toBe('hace 2 años');
  });
});

import { describe, expect, it } from 'vitest';
import type { Volume } from './covers-api';
import { localeLabel, localesOf } from './volume-queries';

const volume = (number: number, ...locales: string[]): Volume => ({
  volume: String(number),
  covers: locales.map((locale, index) => ({ locale, imageUrl: `/${number}-${locale}-${index}` })),
  chapters: null,
});

describe('localesOf', () => {
  it('puts first the locale with most volumes, counting each volume once', () => {
    expect(localesOf([volume(1, 'ja', 'ko', 'ko', 'ko'), volume(2, 'ja'), volume(3, 'ja', 'en')])).toEqual([
      'ja',
      'en',
      'ko',
    ]);
  });

  it('breaks ties by es, es-la, en, ja and then the rest', () => {
    expect(localesOf([volume(1, 'ko', 'ja', 'en', 'es-la', 'es')])).toEqual(['es', 'es-la', 'en', 'ja', 'ko']);
    expect(localesOf([])).toEqual([]);
  });

  it('names them in Spanish', () => {
    expect(localeLabel('en')).toBe('Inglés');
    expect(localeLabel('es-la')).toBe('Español (Latinoamérica)');
  });
});

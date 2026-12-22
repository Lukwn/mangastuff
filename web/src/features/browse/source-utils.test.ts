import { describe, expect, it } from 'vitest';
import type { SourceItemFragment } from '../../graphql/generated/graphql';
import { onePerSite, pickLanguage } from './source-utils';

const source = (name: string, lang: string, iconUrl = `/icon/${name}`) =>
  ({ id: `${iconUrl}-${name}-${lang}`, name, lang, iconUrl, displayName: `${name} (${lang})` }) as SourceItemFragment;

describe('pickLanguage', () => {
  it('follows the order of preference', () => {
    expect(pickLanguage(['all', 'en', 'es'], ['es', 'en'])).toBe('es');
    expect(pickLanguage(['all', 'en', 'fr'], ['es', 'en'])).toBe('en');
  });

  it('takes the base of a regional language, or another region of it', () => {
    expect(pickLanguage(['es-419', 'es'], ['es-ES'])).toBe('es');
    expect(pickLanguage(['en', 'es-419'], ['es-ES', 'en'])).toBe('es-419');
  });

  it('falls back to the first one', () => {
    expect(pickLanguage(['ja', 'ko'], ['es'])).toBe('ja');
  });
});

describe('onePerSite', () => {
  const dex = ['all', 'en', 'es', 'fr'].map((lang) => source('MangaDex', lang));

  it('keeps one source of a site with many languages', () => {
    const result = onePerSite([...dex, source('TuManga', 'es')], ['es', 'en']);
    expect(result.sources.map((item) => item.displayName)).toEqual(['MangaDex (es)', 'TuManga (es)']);
    expect(result.languages).toHaveLength(4);
  });

  it('still searches sites that are only in another language', () => {
    expect(onePerSite([...dex, source('Asura', 'en')], ['es']).sources.map((item) => item.lang)).toEqual(['es', 'en']);
  });

  it('does not mix extensions whose sources share a name', () => {
    const result = onePerSite([source('Manga', 'es', '/icon/a'), source('Manga', 'en', '/icon/b')], ['es']);
    expect(result.sources).toHaveLength(2);
    expect(result.languages).toEqual([]);
  });
});

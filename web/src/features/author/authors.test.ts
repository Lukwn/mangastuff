import { describe, expect, it } from 'vitest';
import type { DiscoverMedia, StaffRef, StaffWorkEdge } from '../home/anilist-client';
import { creatorsOf, indexOfNamed, isCreator, roleLabel, worksOf } from './authors';

const staff = (id: number, full: string, native: string | null = null): StaffRef => ({ id, name: { full, native } });
const work = (staffRole: string, id: number, extra: { format?: string; isAdult?: boolean } = {}): StaffWorkEdge => ({
  staffRole,
  node: { id, ...extra } as DiscoverMedia & { isAdult?: boolean },
});

describe('authors', () => {
  it('only those who make the manga are creators', () => {
    for (const role of ['Story & Art', 'Story', 'Art', 'Original Story', 'Original Creator', 'Illustration', 'Character Design']) {
      expect(isCreator(role), role).toBe(true);
    }
    for (const role of ['Translator (English)', 'Lettering', 'Supervisor', 'Assistant', 'Art Assistant', null]) {
      expect(isCreator(role), String(role)).toBe(false);
    }
  });

  it('lists one per person, in the order given', () => {
    const writer = staff(2, 'Writer');
    const artist = staff(1, 'Artist');
    const edges = [
      { role: 'Story', node: writer },
      { role: 'Translator', node: staff(3, 'Other') },
      { role: 'Art', node: artist },
      { role: 'Original Creator', node: writer },
    ];
    expect(creatorsOf(edges)).toEqual([writer, artist]);
  });

  it('only says the role when it is not all of it', () => {
    expect(roleLabel(['Story & Art'])).toBeNull();
    expect(roleLabel(['Story', 'Art'])).toBeNull();
    expect(roleLabel(['Story'])).toBe('Guion');
    expect(roleLabel(['Illustration'])).toBe('Dibujo');
    expect(roleLabel(['Original Creator'])).toBe('Obra original');
  });

  it('joins works, and novels and adult ones only count if owned', () => {
    const edges = [
      work('Story', 1),
      work('Art', 1),
      work('Story', 2, { format: 'NOVEL' }),
      work('Art', 3, { isAdult: true }),
      work('Art', 4, { isAdult: true }),
      work('Translator', 5),
    ];
    const works = worksOf(edges, (media) => media.id === 4);
    expect(works.map((item) => item.media.id)).toEqual([1, 4]);
    expect(works.map((item) => item.role)).toEqual([null, 'Dibujo']);
  });

  it('picks the creator by the tapped name, in any order and without accents', () => {
    const creators = [staff(1, 'Tsugumi Ohba', '大場つぐみ'), staff(2, 'Takeshi Obata', '小畑健')];
    expect(indexOfNamed(creators, 'OBATA, Takéshi')).toBe(1);
    expect(indexOfNamed(creators, '小畑 健')).toBe(1);
    expect(indexOfNamed(creators, 'Nobody')).toBe(0);
    expect(indexOfNamed(creators, undefined)).toBe(0);
  });
});

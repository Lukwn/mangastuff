import { describe, expect, it } from 'vitest';
import { copiesOf, isCopy, nextChapter, previousChapter, unreadLeft } from './chapter-copies';

/** «12A 12B 13»: number and group, in reading order. «*» marks a read one. */
function list(spec: string) {
  return spec.split(' ').map((item, index) => {
    const [, number, scanlator, part, read] = /^(-?\d+)([A-Z]?)(\.\d)?(\*?)$/.exec(item)!;
    return {
      id: index + 1,
      name: item.replace('*', ''),
      chapterNumber: Number(number),
      sourceOrder: index + 1,
      scanlator: scanlator || null,
      isRead: read === '*',
      part,
    };
  });
}
type Chapters = ReturnType<typeof list>;

const find = (chapters: Chapters, name: string) => chapters.find((chapter) => chapter.name === name)!;
const next = (chapters: Chapters, name: string) => nextChapter(chapters, find(chapters, name))?.name;
const previous = (chapters: Chapters, name: string) => previousChapter(chapters, find(chapters, name))?.name;

describe('isCopy', () => {
  const at = (chapterNumber: number, scanlator: string | null) => ({ chapterNumber, scanlator, sourceOrder: 0 });

  it('needs a number and two different groups', () => {
    expect(isCopy(at(1, 'A'), at(1, 'B'))).toBe(true);
    expect(isCopy(at(1, 'A'), at(1, ' A '))).toBe(false);
    expect(isCopy(at(1, 'A'), at(2, 'B'))).toBe(false);
    expect(isCopy(at(1, null), at(1, 'B'))).toBe(false);
    expect(isCopy(at(1, '  '), at(1, 'B'))).toBe(false);
    expect(isCopy(at(-1, 'A'), at(-1, 'B'))).toBe(false);
  });
});

describe('next and previous chapter', () => {
  it('stay with the group and skip the copies', () => {
    const chapters = list('12A 12B 13A 13B');
    expect(next(chapters, '12A')).toBe('13A');
    expect(next(chapters, '12B')).toBe('13B');
    expect(previous(chapters, '13A')).toBe('12A');
    expect(next(chapters, '13A')).toBeUndefined();
    expect(previous(chapters, '12B')).toBeUndefined();
  });

  it('go through the parts of a group', () => {
    const chapters = list('12A.1 12B 12A.2 13');
    expect(nextChapter(chapters, chapters[0]!)?.id).toBe(3);
    expect(next(chapters, '12B')).toBe('13');
  });

  it('take another group where theirs has none', () => {
    const chapters = list('12A 12C 13B 13A.1 13A.2 14A');
    expect(nextChapter(chapters, find(chapters, '12A'))?.id).toBe(4);
    expect(next(chapters, '12C')).toBe('13B');
    expect(previousChapter(chapters, find(chapters, '14A'))?.id).toBe(5);
  });

  it('are the plain neighbours without groups or numbers', () => {
    const chapters = list('1 1 -1A -1B 2');
    expect(nextChapter(chapters, chapters[0]!)?.id).toBe(2);
    expect(nextChapter(chapters, chapters[2]!)?.id).toBe(4);
    expect(previousChapter(chapters, chapters[4]!)?.id).toBe(4);
  });
});

describe('copiesOf', () => {
  it('takes the ones next to it, on both sides', () => {
    const chapters = list('1B 1A 1C 2A 1D');
    expect(copiesOf(chapters, find(chapters, '1A')).map((chapter) => chapter.name)).toEqual(['1B', '1C']);
  });
});

describe('unreadLeft', () => {
  it('counts each chapter once, without the current one', () => {
    expect(unreadLeft(list('12A 12B 13A 13B 13A 14B'), 1)).toBe(3);
    expect(unreadLeft(list('1A* 2A 2B* 3 3'), 2)).toBe(2);
  });

  it('counts a number that comes back in another season', () => {
    expect(unreadLeft(list('1A 2A 1B'), 1)).toBe(2);
  });
});

import { describe, expect, it } from 'vitest';
import { groupByVolume, groupCaption, groupTitle, namedVolume } from './volume-groups';

interface Options {
  name?: (number: number) => string;
  read?: (number: number) => boolean;
}

function list(numbers: number[], { name = (n) => `Chapter ${n}`, read = () => false }: Options = {}) {
  return numbers.map((number, index) => ({
    id: index + 1,
    name: name(number),
    chapterNumber: number,
    sourceOrder: index + 1,
    isRead: read(number),
  }));
}

const span = (first: number, last: number) => Array.from({ length: last - first + 1 }, (_, index) => first + index);

const vol = (volume: number, first?: number, last?: number) => ({
  volume: String(volume),
  chapters: first === undefined ? null : ([first, last!] as [number, number]),
});

/** «v1: 1 2 3» for each group. */
function shape(volumes: ReturnType<typeof vol>[], chapters: ReturnType<typeof list>) {
  return groupByVolume(volumes, chapters)?.map(
    (group) => `${group.key}: ${group.chapters.map((chapter) => chapter.chapterNumber).join(' ')}`,
  );
}

describe('namedVolume', () => {
  it('reads the volume at the start of a name', () => {
    expect(namedVolume('Vol.7 Ch.55 - Title')).toBe(7);
    expect(namedVolume('Volume 7 Chapter 55')).toBe(7);
    expect(namedVolume('volumen 07')).toBe(7);
    expect(namedVolume('Tomo 3')).toBe(3);
    expect(namedVolume(' [Vol. 2.5] Extra')).toBe(2.5);
    expect(namedVolume('(Vol 0) Prologue')).toBe(0);
  });

  it('ignores anything else', () => {
    expect(namedVolume('Vol.TBD Ch.1')).toBeNull();
    expect(namedVolume('Volcano 3')).toBeNull();
    expect(namedVolume('Ch.55 Vol.7')).toBeNull();
  });
});

describe('chapter names', () => {
  const named = (volumeOf: (n: number) => number | null) => (n: number) => {
    const volume = volumeOf(n);
    return volume === null ? `Ch.${n}` : `Vol.${volume} Ch.${n}`;
  };

  it('are enough on their own', () => {
    expect(shape([], list(span(1, 6), { name: named((n) => Math.ceil(n / 3)) }))).toEqual(['v1: 1 2 3', 'v2: 4 5 6']);
  });

  it('win over the listed ranges and drop the ones in their way', () => {
    const chapters = list(span(1, 12), { name: named((n) => (n <= 8 ? Math.ceil(n / 4) : null)) });
    const volumes = [vol(1, 1, 2), vol(2, 3, 9), vol(3, 8, 10), vol(4, 9, 12)];
    expect(shape(volumes, chapters)).toEqual(['v1: 1 2 3 4', 'v2: 5 6 7 8', 'v4: 9 10 11 12']);
  });

  it('are not trusted when fewer than half have one', () => {
    const chapters = list(span(1, 8), { name: named((n) => (n <= 3 ? 9 : null)) });
    expect(shape([vol(1, 1, 4), vol(2, 5, 8)], chapters)).toEqual(['v1: 1 2 3 4', 'v2: 5 6 7 8']);
  });

  it('are not trusted when the volumes go down', () => {
    const chapters = list(span(1, 8), { name: named((n) => (n <= 4 ? 2 : 1)) });
    expect(shape([], chapters)).toBeUndefined();
    expect(shape([vol(1, 1, 4), vol(2, 5, 8)], chapters)).toEqual(['v1: 1 2 3 4', 'v2: 5 6 7 8']);
  });
});

describe('ranges', () => {
  it('drop one that does not start after the previous', () => {
    const volumes = [vol(1, 1, 4), vol(2, 1, 8), vol(3, 5, 8)];
    expect(shape(volumes, list(span(1, 8)))).toEqual(['v1: 1 2 3 4', 'v3: 5 6 7 8']);
  });

  it('keep the extras of the last chapter, up to where the next starts', () => {
    const volumes = [vol(1, 1, 8), vol(2, 9, 10.5), vol(3, 10.5, 12)];
    expect(shape(volumes, list([1, 8, 8.5, 9, 10, 10.5, 11]))).toEqual(['v1: 1 8 8.5', 'v2: 9 10', 'v3: 10.5 11']);
  });
});

describe('gaps', () => {
  it('give a short tail to the volume before', () => {
    const volumes = [vol(1, 1, 4), vol(2, 7, 10)];
    expect(shape(volumes, list(span(1, 10)))).toEqual(['v1: 1 2 3 4 5 6', 'v2: 7 8 9 10']);
  });

  it('are loose when longer between consecutive volumes', () => {
    const volumes = [vol(1, 1, 4), vol(2, 8, 11)];
    expect(shape(volumes, list(span(1, 11)))).toEqual(['v1: 1 2 3 4', 'loose:1:2: 5 6 7', 'v2: 8 9 10 11']);
  });

  it('go to the only volume without range in between', () => {
    const volumes = [vol(1, 1, 4), vol(2), vol(3, 8, 11)];
    expect(shape(volumes, list(span(1, 11)))).toEqual(['v1: 1 2 3 4', 'v2: 5 6 7', 'v3: 8 9 10 11']);
  });

  it('are loose when too short or too long for that volume', () => {
    const short = [vol(1, 1, 4), vol(2), vol(3, 7, 10)];
    expect(shape(short, list(span(1, 10)))).toEqual(['v1: 1 2 3 4', 'loose:1:3: 5 6', 'v3: 7 8 9 10']);
    const long = [vol(1, 1, 30), vol(2), vol(3, 57, 86)];
    expect(shape(long, list(span(1, 86)))?.[1]).toBe(`loose:1:3: ${span(31, 56).join(' ')}`);
  });

  it('are loose with several volumes in between', () => {
    const volumes = [vol(1, 1, 10), vol(2), vol(3), vol(4, 16, 25)];
    expect(shape(volumes, list(span(1, 25)))?.[1]).toBe('loose:1:4: 11 12 13 14 15');
  });
});

describe('outside the ranges', () => {
  it('gives the chapters before volume 1 to it', () => {
    expect(shape([vol(1, 2, 4), vol(2, 5, 8)], list(span(0, 8)))?.[0]).toBe('v1: 0 1 2 3 4');
  });

  it('leaves them loose before another volume, and after the last', () => {
    const volumes = [vol(2, 3, 6), vol(3, 7, 10)];
    expect(shape(volumes, list(span(1, 12)))).toEqual([
      'loose::2: 1 2',
      'v2: 3 4 5 6',
      'v3: 7 8 9 10',
      'loose:3:: 11 12',
    ]);
  });
});

describe('chapters without number', () => {
  it('go with the chapter before them, or with the first group', () => {
    const chapters = list([-1, 1, 2, 3, -1, 4]);
    expect(shape([vol(1, 1, 3), vol(2, 4, 4)], chapters)).toEqual(['v1: -1 1 2 3 -1', 'v2: 4']);
    expect(groupByVolume([vol(1, 1, 3), vol(2, 4, 4)], chapters)![0]!.total).toBe(5);
  });
});

describe('no volumes view', () => {
  it('needs two volumes with chapters', () => {
    expect(groupByVolume([], list(span(1, 9)))).toBeNull();
    expect(groupByVolume([vol(1, 1, 9), vol(2, 10, 18)], list(span(1, 9)))).toBeNull();
    expect(groupByVolume([vol(1, 1, 3), vol(2, 4, 6)], [])).toBeNull();
  });

  it('needs half of the numbered chapters in them', () => {
    const volumes = [vol(1, 1, 2), vol(2, 3, 4)];
    expect(groupByVolume(volumes, list(span(1, 8)))).not.toBeNull();
    expect(groupByVolume(volumes, list(span(1, 9)))).toBeNull();
  });

  it('gives up when each season is numbered from 1', () => {
    const volumes = [vol(1, 1, 10), vol(2, 11, 20)];
    expect(groupByVolume(volumes, list([...span(1, 20), ...span(1, 20)]))).toBeNull();
  });

  it('bears a few chapters out of place', () => {
    expect(groupByVolume([vol(1, 1, 10), vol(2, 11, 20)], list([...span(1, 20), 2]))).not.toBeNull();
  });
});

describe('counts', () => {
  it('take the copies of a chapter once, read if any is', () => {
    const chapters = list([1, 1, 2, 2, 3, 3]).map((chapter, index) => ({ ...chapter, isRead: index === 1 }));
    const [first] = groupByVolume([vol(1, 1, 2), vol(2, 3, 3)], chapters)!;
    expect(first).toMatchObject({ total: 2, read: 1 });
    expect(first!.chapters).toHaveLength(4);
  });

  it('returns the chapters of the caller, in reading order', () => {
    const chapters = list(span(1, 4)).map((chapter) => ({ ...chapter, scanlator: 'A' }));
    const [first] = groupByVolume([vol(1, 1, 2), vol(2, 3, 4)], [...chapters].reverse())!;
    expect(first!.chapters[0]).toBe(chapters[0]);
    expect(first!.chapters[0]!.scanlator).toBe('A');
  });
});

describe('real series', () => {
  it('Vagabond: every volume with its range', () => {
    const volumes = span(1, 38).map((n) => vol(n, (n - 1) * 8 + 1, n === 38 ? 327 : n * 8));
    const groups = groupByVolume(volumes, list(span(1, 327)))!;
    expect(groups.map((group) => group.volume)).toEqual(span(1, 38).map(String));
    expect(groups.reduce((sum, group) => sum + group.total, 0)).toBe(327);
    expect(groupCaption(groups[37]!)).toBe('Capítulos 297 a 327');
  });

  it('One Piece: a long loose stretch in the middle', () => {
    // Volumes 1-7 up to chapter 62, 61-116 from 596 to 1155, nothing known in between.
    const volumes = span(1, 117).map((n) => {
      if (n <= 7) return vol(n, (n - 1) * 9 + 1, n * 9 - (n === 7 ? 1 : 0));
      if (n >= 61 && n <= 116) return vol(n, 596 + (n - 61) * 10, 605 + (n - 61) * 10);
      return vol(n);
    });
    const groups = groupByVolume(volumes, list(span(1, 1200)))!;
    expect(groups.map((group) => group.key)).toEqual([
      ...span(1, 7).map((n) => `v${n}`),
      'loose:7:61',
      ...span(61, 116).map((n) => `v${n}`),
      'loose:116:',
    ]);
    expect(groupTitle(groups[7]!)).toBe('Entre el 7 y el 61');
    expect(groupCaption(groups[7]!)).toBe('Capítulos 63 a 595');
    expect(groupTitle(groups.at(-1)!)).toBe('Después del 116');
  });

  it('Frieren: too little is known', () => {
    const volumes = [vol(1, 1, 2), ...span(2, 11).map((n) => vol(n)), vol(12, 108, 117), vol(13, 118, 127), vol(14, 128, 137)];
    expect(groupByVolume(volumes, list(span(1, 140)))).toBeNull();
  });
});

describe('texts', () => {
  it('title each group', () => {
    expect(groupTitle({ volume: '7', after: null, before: null })).toBe('Tomo 7');
    expect(groupTitle({ volume: null, after: null, before: '12' })).toBe('Antes del 12');
  });

  it('say what a group holds and how much is read', () => {
    const chapters = list([55, 56, 63]);
    expect(groupCaption({ chapters, total: 9, read: 0 })).toBe('Capítulos 55 a 63');
    expect(groupCaption({ chapters, total: 9, read: 3 })).toBe('Capítulos 55 a 63, 3 de 9 leídos');
    expect(groupCaption({ chapters: list([5]), total: 1, read: 1 })).toBe('Capítulo 5, leído');
    expect(groupCaption({ chapters: list([-1]), total: 1, read: 0 })).toBe('');
    expect(groupCaption({ chapters: list([-1]), total: 1, read: 1 })).toBe('Leído');
  });
});

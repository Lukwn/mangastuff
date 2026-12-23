import type { ChapterListItemFragment } from '../../graphql/generated/graphql';
import { chapterNumber } from './chapter-label';

// Which chapters go in which volume. Never put one under a volume we are not reasonably sure of.
// Android has the same rules in ui/manga/VolumeGroups.kt: change both together.

type Chapter = Pick<ChapterListItemFragment, 'id' | 'name' | 'chapterNumber' | 'sourceOrder' | 'isRead'>;

interface Volume {
  volume: string;
  chapters: [first: number, last: number] | null;
}

export interface VolumeGroup<T extends Chapter = Chapter> {
  /** «v7», «loose:7:61», «loose:116:»… */
  key: string;
  /** Null for chapters between volumes, or outside them. */
  volume: string | null;
  /** Of a loose group: the volumes around it, when there are. */
  after: string | null;
  before: string | null;
  /** In reading order. */
  chapters: T[];
  /** Distinct chapters: copies by several groups count once, and it is read if any of them is. */
  total: number;
  read: number;
}

interface Range {
  volume: number;
  first: number;
  last: number;
}

type Place = { volume: number } | { volume: null; after: number | null; before: number | null };

/** A gap this short right after a volume is its tail. */
const TAIL_AT_MOST = 2;
/** Chapters a single volume without range can hold. */
const WHOLE_VOLUME = { min: 3, max: 25 };
/** Going back this far in numbers, this often, means the source numbers each season from 1. */
const RESTART = { drop: 5, share: 0.1 };

const VOLUME_PREFIX = /^\s*[[(]?\s*(?:volume|volumen|vol|tomo)\.?\s*0*(\d+(?:\.\d+)?)/i;

/** The volume at the start of a name such as «Vol.7 Ch.55 - Title». */
export function namedVolume(name: string): number | null {
  const match = VOLUME_PREFIX.exec(name);
  return match ? Number(match[1]) : null;
}

const isNumbered = (chapter: Chapter) => chapter.chapterNumber >= 0;

function startsAgain(ordered: readonly Chapter[]): boolean {
  const numbered = ordered.filter(isNumbered);
  let highest = 0;
  let back = 0;
  for (const { chapterNumber: number } of numbered) {
    if (highest - number > RESTART.drop) back++;
    highest = Math.max(highest, number);
  }
  return back > numbered.length * RESTART.share;
}

/** Volume by chapter id, or nothing when the names cannot be trusted. */
function trustedNames(ordered: readonly Chapter[]): Map<number, number> {
  const names = new Map<number, number>();
  let previous = 0;
  for (const chapter of ordered) {
    const volume = namedVolume(chapter.name);
    if (volume === null) continue;
    if (volume < previous) return new Map();
    previous = volume;
    names.set(chapter.id, volume);
  }
  const numbered = ordered.filter(isNumbered);
  const withName = numbered.filter((chapter) => names.has(chapter.id)).length;
  return withName * 2 >= numbered.length ? names : new Map();
}

function namedRanges(ordered: readonly Chapter[], names: ReadonlyMap<number, number>): Range[] {
  const ranges = new Map<number, Range>();
  for (const chapter of ordered.filter(isNumbered)) {
    const volume = names.get(chapter.id);
    if (volume === undefined) continue;
    const number = chapter.chapterNumber;
    const range = ranges.get(volume);
    ranges.set(volume, {
      volume,
      first: Math.min(number, range?.first ?? number),
      last: Math.max(number, range?.last ?? number),
    });
  }
  return [...ranges.values()];
}

/** The same volume, an overlap, or chapters on the wrong side of it. */
function contradicts(listed: Range, named: Range): boolean {
  if (listed.volume === named.volume) return true;
  return listed.volume < named.volume ? listed.last >= named.first : listed.first <= named.last;
}

/** By volume number, each starting after the one before; what the names say wins. */
function volumeRanges(volumes: readonly Volume[], named: readonly Range[]): Range[] {
  const listed = volumes
    .flatMap(({ volume, chapters }) =>
      chapters ? [{ volume: Number(volume), first: chapters[0], last: chapters[1] }] : [],
    )
    .filter((range) => !named.some((other) => contradicts(range, other)));
  const kept: Range[] = [];
  for (const range of [...listed, ...named].sort((a, b) => a.volume - b.volume)) {
    const previous = kept[kept.length - 1];
    if (!previous || range.first > previous.first) kept.push(range);
  }
  return kept;
}

const loose = (after: number | null, before: number | null): Place => ({ volume: null, after, before });

/** Where the numbers between two ranged volumes go. `between`: the volumes of the list there. */
function gapPlace(numbers: readonly number[], after: number, before: number, between: readonly number[]): Place {
  const whole = new Set(numbers.map(Math.floor)).size;
  if (between.length === 0 && whole <= TAIL_AT_MOST) return { volume: after };
  const [only] = between;
  if (between.length === 1 && whole >= WHOLE_VOLUME.min && whole <= WHOLE_VOLUME.max) return { volume: only! };
  return loose(after, before);
}

function placeNumbers(
  numbers: Iterable<number>,
  ranges: readonly Range[],
  volumes: readonly number[],
): Map<number, Place> {
  const places = new Map<number, Place>();
  const gaps = new Map<number, number[]>();
  const first = ranges[0];
  for (const number of numbers) {
    const at = ranges.findLastIndex((range) => range.first <= number);
    const range = ranges[at];
    if (!range) {
      places.set(number, first?.volume === 1 ? { volume: 1 } : loose(null, first?.volume ?? null));
    } else if (number < Math.floor(range.last) + 1) {
      places.set(number, { volume: range.volume });
    } else if (!ranges[at + 1]) {
      places.set(number, loose(range.volume, null));
    } else {
      const gap = gaps.get(at);
      if (gap) gap.push(number);
      else gaps.set(at, [number]);
    }
  }
  for (const [at, gap] of gaps) {
    const after = ranges[at]!.volume;
    const before = ranges[at + 1]!.volume;
    const between = volumes.filter((volume) => volume > after && volume < before);
    const place = gapPlace(gap, after, before, between);
    for (const number of gap) places.set(number, place);
  }
  return places;
}

const keyOf = (place: Place) =>
  place.volume === null ? `loose:${place.after ?? ''}:${place.before ?? ''}` : `v${place.volume}`;

/** A loose group goes right before the volume that follows it. */
function compare(a: Place, b: Place): number {
  const at = (place: Place) => place.volume ?? place.before ?? Number.MAX_SAFE_INTEGER;
  return at(a) - at(b) || Number(a.volume !== null) - Number(b.volume !== null);
}

/** The chapters of each place; one without number goes with the chapter before it. */
function fillPlaces<T extends Chapter>(
  ordered: readonly T[],
  placeOf: (chapter: T) => Place | undefined,
): { place: Place; chapters: T[] }[] {
  const filled = new Map<string, { place: Place; chapters: T[] }>();
  const leading: T[] = [];
  let current: Place | undefined;
  for (const chapter of ordered) {
    current = placeOf(chapter) ?? current;
    if (!current) {
      leading.push(chapter);
      continue;
    }
    const key = keyOf(current);
    const group = filled.get(key);
    if (group) group.chapters.push(chapter);
    else filled.set(key, { place: current, chapters: [chapter] });
  }
  const groups = [...filled.values()].sort((a, b) => compare(a.place, b.place));
  groups[0]?.chapters.unshift(...leading);
  return groups;
}

function toGroup<T extends Chapter>(place: Place, chapters: T[]): VolumeGroup<T> {
  const read = new Map<number | string, boolean>();
  for (const chapter of chapters) {
    const id = isNumbered(chapter) ? chapter.chapterNumber : `id:${chapter.id}`;
    read.set(id, chapter.isRead || read.get(id) === true);
  }
  const text = (volume: number | null) => (volume === null ? null : String(volume));
  return {
    key: keyOf(place),
    volume: text(place.volume),
    after: place.volume === null ? text(place.after) : null,
    before: place.volume === null ? text(place.before) : null,
    chapters,
    total: read.size,
    read: [...read.values()].filter(Boolean).length,
  };
}

const distinctNumbers = (chapters: readonly Chapter[]) =>
  new Set(chapters.filter(isNumbered).map((chapter) => chapter.chapterNumber));

/** Enough to show by volumes: two of them, holding at least half of the numbered chapters. */
function isWorthShowing(groups: readonly VolumeGroup[], chapters: readonly Chapter[]): boolean {
  const inVolumes = groups.filter((group) => group.volume !== null);
  const held = distinctNumbers(inVolumes.flatMap((group) => group.chapters));
  return inVolumes.length >= 2 && held.size * 2 >= distinctNumbers(chapters).size;
}

/** The chapters by volume, in reading order, or null when they cannot be told apart well enough. */
export function groupByVolume<T extends Chapter>(
  volumes: readonly Volume[],
  chapters: readonly T[],
): VolumeGroup<T>[] | null {
  const ordered = [...chapters].sort((a, b) => a.sourceOrder - b.sourceOrder);
  if (startsAgain(ordered)) return null;

  const names = trustedNames(ordered);
  const ranges = volumeRanges(volumes, namedRanges(ordered, names));
  const listed = [...new Set([...volumes.map((volume) => Number(volume.volume)), ...names.values()])];
  const unnamed = ordered.filter((chapter) => !names.has(chapter.id));
  const places = placeNumbers(distinctNumbers(unnamed), ranges, listed);

  const groups = fillPlaces(ordered, (chapter) => {
    const named = names.get(chapter.id);
    if (named !== undefined) return { volume: named };
    return isNumbered(chapter) ? places.get(chapter.chapterNumber) : undefined;
  }).map((group) => toGroup(group.place, group.chapters));

  return isWorthShowing(groups, ordered) ? groups : null;
}

export function groupTitle({ volume, after, before }: Pick<VolumeGroup, 'volume' | 'after' | 'before'>): string {
  if (volume !== null) return `Tomo ${volume}`;
  if (after !== null && before !== null) return `Entre el ${after} y el ${before}`;
  return after !== null ? `Después del ${after}` : `Antes del ${before}`;
}

function numbersCaption(chapters: readonly Chapter[]): string {
  const numbers = [...distinctNumbers(chapters)];
  if (numbers.length === 0) return '';
  const format = (number: number) => chapterNumber({ chapterNumber: number });
  const first = format(Math.min(...numbers));
  const last = format(Math.max(...numbers));
  return first === last ? `Capítulo ${first}` : `Capítulos ${first} a ${last}`;
}

/** «Capítulos 55 a 63, 3 de 9 leídos». */
export function groupCaption({ chapters, total, read }: Pick<VolumeGroup, 'chapters' | 'total' | 'read'>): string {
  const numbers = numbersCaption(chapters);
  const state = read === 0 ? '' : read === total ? 'leído' : `${read} de ${total} leídos`;
  if (numbers && state) return `${numbers}, ${state}`;
  // Without numbers the state stands alone.
  return numbers || state.replace(/^l/, 'L');
}

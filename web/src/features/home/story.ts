import type { LibraryManga } from '../library/library-utils';
import type { MediaRelation } from './anilist-client';
import { findInLibrary, preferredTitle } from './home-utils';

export type StoryKind = 'PREQUEL' | 'SEQUEL' | 'PARENT';

/** In the order they are shown, with their label for one and for several. */
const KINDS: readonly [StoryKind, string, string][] = [
  ['PREQUEL', 'Precuela', 'Precuelas'],
  ['SEQUEL', 'Secuela', 'Secuelas'],
  ['PARENT', 'Serie principal', 'Series principales'],
];
const MAX_PER_KIND = 3;

export interface StoryEntry {
  media: MediaRelation['media'];
  /** Set when it is in the library. */
  manga: LibraryManga | undefined;
  title: string;
}

export interface StoryGroup {
  kind: StoryKind;
  label: string;
  entries: StoryEntry[];
}

/** The mangas of one kind of relation, in AniList's order. Adult ones only if already in the library. */
export function storyEntries(
  relations: readonly MediaRelation[],
  kind: StoryKind,
  libraryIndex: ReadonlyMap<string, LibraryManga>,
): StoryEntry[] {
  const seen = new Set<number>();
  return relations.flatMap(({ relationType, media }) => {
    if (relationType !== kind || media.type !== 'MANGA' || media.format === 'NOVEL' || seen.has(media.id)) return [];
    const manga = findInLibrary(media, libraryIndex);
    if (media.isAdult && !manga) return [];
    seen.add(media.id);
    return [{ media, manga, title: manga?.title ?? preferredTitle(media) }];
  });
}

export function storyGroups(
  relations: readonly MediaRelation[],
  libraryIndex: ReadonlyMap<string, LibraryManga>,
): StoryGroup[] {
  return KINDS.flatMap(([kind, one, several]) => {
    const entries = storyEntries(relations, kind, libraryIndex).slice(0, MAX_PER_KIND);
    return entries.length > 0 ? [{ kind, label: entries.length > 1 ? several : one, entries }] : [];
  });
}

// Who counts as an author and what of theirs is shown. Pure functions; the Android app has
// the same rules in data/discover/Authors.kt (keep them in sync).

import type { DiscoverMedia, StaffEdge, StaffRef, StaffWorkEdge } from '../home/anilist-client';
import { normalizeForSearch } from '../library/library-utils';

/** A manga of an author; `role` only says something when they did not do all of it. */
export interface AuthorWork {
  media: DiscoverMedia;
  role: string | null;
}

const CREATOR = /^(story|art|original|illustrat|character design)/i;
const ASSISTANT = /assist/i;
const WORDS = /[^\p{L}\p{N}]+/gu;

export function isCreator(role: string | null): boolean {
  return role !== null && CREATOR.test(role.trim()) && !ASSISTANT.test(role);
}

/** The creators of a manga, one per person, in AniList's order. */
export function creatorsOf(edges: readonly StaffEdge[]): StaffRef[] {
  const creators = new Map<number, StaffRef>();
  for (const { role, node } of edges) {
    if (isCreator(role) && !creators.has(node.id)) creators.set(node.id, node);
  }
  return [...creators.values()];
}

export function roleLabel(roles: readonly string[]): string | null {
  const all = roles.map((role) => role.trim().toLowerCase());
  const story = all.some((role) => role.startsWith('story'));
  const art = all.some(
    (role) => role.startsWith('art') || role.startsWith('illustrat') || role.startsWith('story & art'),
  );
  if (story && art) return null;
  if (story) return 'Guion';
  if (art) return 'Dibujo';
  return all.some((role) => role.startsWith('original')) ? 'Obra original' : null;
}

/** One entry per manga. Novels and adult ones only if they are already in the library. */
export function worksOf(
  edges: readonly StaffWorkEdge[],
  inLibrary: (media: DiscoverMedia) => boolean,
): AuthorWork[] {
  const byMedia = new Map<number, { media: StaffWorkEdge['node']; roles: string[] }>();
  for (const { staffRole, node } of edges) {
    if (staffRole === null || !isCreator(staffRole)) continue;
    const work = byMedia.get(node.id);
    if (work) work.roles.push(staffRole);
    else byMedia.set(node.id, { media: node, roles: [staffRole] });
  }
  return [...byMedia.values()]
    .filter(({ media }) => (media.format !== 'NOVEL' && !media.isAdult) || inLibrary(media))
    .map(({ media, roles }) => ({ media, role: roleLabel(roles) }));
}

const words = (text: string) => normalizeForSearch(text).split(WORDS).filter(Boolean);

/**
 * Which of `creators` the tapped author line names, in any word order and without accents;
 * the first one if none does.
 */
export function indexOfNamed(creators: readonly StaffRef[], text: string | undefined): number {
  if (!text?.trim()) return 0;
  const tapped = new Set(words(text));
  const joined = normalizeForSearch(text).replace(WORDS, '');
  const index = creators.findIndex(({ name }) => {
    const full = words(name.full ?? '');
    const native = normalizeForSearch(name.native ?? '').replace(WORDS, '');
    return (full.length > 0 && full.every((word) => tapped.has(word))) || (native !== '' && joined.includes(native));
  });
  return Math.max(0, index);
}

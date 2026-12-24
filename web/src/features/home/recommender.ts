// Personal recommendations: which mangas the user cares about, which AniList entry each
// one is, and how the entries other readers recommend add up. Pure functions; the
// Android app has the same logic in data/discover/Recommender.kt (keep them in sync).

import { normalizeForSearch } from '../library/library-utils';
import type { DiscoverMedia } from './anilist-client';

/** What the recommender needs to know about a library manga. */
export interface LibraryEntry {
  id: number;
  title: string;
  /** Unix seconds; 0 if unknown. */
  inLibraryAt: number;
  /** Unix seconds; 0 if never read. */
  lastReadAt: number;
  /** Number of the last chapter read, -1 if unknown. */
  lastChapterNumber: number;
}

/** A library manga already matched to AniList. */
export interface Seed {
  mediaId: number;
  title: string;
  weight: number;
}

export interface MediaRecommendation {
  id: number;
  /** Net votes from AniList readers. */
  rating: number;
}

export interface RankedRecommendation {
  id: number;
  score: number;
  /** Library titles that lead to it, the most relevant first. */
  reasons: string[];
}

const DAY_SECONDS = 86_400;
const RECENCY_HALF_LIFE_DAYS = 45;
export const MAX_SEEDS = 10;

/**
 * How much a manga says about the user's current taste: what was read lately and far in
 * counts most, something dropped after a few chapters almost nothing.
 */
export function seedWeight(entry: LibraryEntry, nowSeconds: number): number {
  const daysSince = (seconds: number) => Math.max(0, nowSeconds - seconds) / DAY_SECONDS;
  const recency = (seconds: number) => 0.1 + 0.9 * 0.5 ** (daysSince(seconds) / RECENCY_HALF_LIFE_DAYS);
  // Never opened: adding it still says something, enough to start with a new library.
  if (entry.lastReadAt <= 0) return 0.05 * recency(entry.inLibraryAt);
  const chapters = Math.max(1, entry.lastChapterNumber);
  const engagement = Math.min(1, 0.25 + Math.log2(1 + chapters) / 6);
  const dropped = chapters <= 3 && daysSince(entry.lastReadAt) > 30;
  return recency(entry.lastReadAt) * engagement * (dropped ? 0.2 : 1);
}

/** The most telling library mangas, best first. */
export function pickSeeds(
  entries: readonly LibraryEntry[],
  nowSeconds: number,
  limit = MAX_SEEDS,
): (LibraryEntry & { weight: number })[] {
  return entries
    .map((entry) => ({ ...entry, weight: seedWeight(entry, nowSeconds) }))
    .sort((a, b) => b.weight - a.weight || a.id - b.id)
    .slice(0, limit);
}

/** Title without what sources add to it: "Solo Leveling (Official) [Español]" → "Solo Leveling". */
export function cleanTitle(title: string): string {
  const cleaned = title
    .replace(/[([{][^)\]}]*[)\]}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || title.trim();
}

const comparable = (title: string) =>
  normalizeForSearch(title)
    .replace(/[’'`´]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** The part before a subtitle: "Frieren: Beyond Journey's End" → "Frieren". */
const mainTitle = (title: string) => title.split(/\s*[:–—~]\s*|\s+-\s+/, 1)[0] ?? title;

function bigrams(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (let index = 0; index < text.length - 1; index += 1) {
    const pair = text.slice(index, index + 2);
    counts.set(pair, (counts.get(pair) ?? 0) + 1);
  }
  return counts;
}

/** 0–1. Exact titles win, then the title without its subtitle, then small spelling differences. */
export function titleSimilarity(a: string, b: string): number {
  const left = comparable(cleanTitle(a));
  const right = comparable(cleanTitle(b));
  if (!left || !right) return 0;
  if (left === right) return 1;
  const leftMain = comparable(mainTitle(cleanTitle(a)));
  const rightMain = comparable(mainTitle(cleanTitle(b)));
  if (leftMain.length >= 4 && (leftMain === right || rightMain === left)) return 0.9;
  const leftPairs = bigrams(left);
  const rightPairs = bigrams(right);
  let shared = 0;
  for (const [pair, count] of leftPairs) shared += Math.min(count, rightPairs.get(pair) ?? 0);
  const total = left.length - 1 + (right.length - 1);
  return total > 0 ? Math.min(0.99, (2 * shared) / total) : 0;
}

/** Below this, it is safer to say the manga is not on AniList than to recommend from another one. */
const MIN_TITLE_SIMILARITY = 0.85;

type TitledMedia = Pick<DiscoverMedia, 'id' | 'title' | 'synonyms' | 'popularity'>;

/** The search result that really is `title`, or null. Of two with the same title, the best known. */
export function bestTitleMatch(title: string, candidates: readonly TitledMedia[]): number | null {
  let best = { id: null as number | null, similarity: 0, popularity: 0 };
  for (const media of candidates) {
    const names = [media.title.english, media.title.romaji, media.title.native, ...media.synonyms];
    const similarity = Math.max(0, ...names.map((name) => (name ? titleSimilarity(title, name) : 0)));
    if (similarity < MIN_TITLE_SIMILARITY) continue;
    const popularity = media.popularity ?? 0;
    if (similarity > best.similarity || (similarity === best.similarity && popularity > best.popularity)) {
      best = { id: media.id, similarity, popularity };
    }
  }
  return best.id;
}

/**
 * Adds up what readers recommend after each seed. Being recommended from several mangas
 * beats a lot of votes from a single one: votes count logarithmically, and relative to
 * the most voted recommendation of the same seed (popular mangas gather more votes).
 */
export function rankRecommendations(
  seeds: readonly Seed[],
  recommendations: ReadonlyMap<number, readonly MediaRecommendation[]>,
): RankedRecommendation[] {
  const seedIds = new Set(seeds.map((seed) => seed.mediaId));
  const ranked = new Map<number, { score: number; reasons: { title: string; points: number }[] }>();
  for (const seed of seeds) {
    const voted = (recommendations.get(seed.mediaId) ?? []).filter((item) => item.rating > 0);
    const top = Math.max(1, ...voted.map((item) => item.rating));
    for (const { id, rating } of voted) {
      if (seedIds.has(id)) continue;
      const points = seed.weight * (Math.log1p(rating) / Math.log1p(top));
      const entry = ranked.get(id) ?? { score: 0, reasons: [] };
      entry.score += points;
      entry.reasons.push({ title: seed.title, points });
      ranked.set(id, entry);
    }
  }
  return [...ranked]
    .map(([id, { score, reasons }]) => ({
      id,
      score,
      reasons: reasons.sort((a, b) => b.points - a.points).map((reason) => reason.title),
    }))
    .sort((a, b) => b.score - a.score || a.id - b.id);
}

export interface RecommendedItem {
  media: DiscoverMedia;
  reasons: string[];
}

export interface BecauseShelf {
  title: string;
  /** AniList id of the seed. */
  mediaId: number;
  items: DiscoverMedia[];
}

export interface PersonalShelves {
  forYou: RecommendedItem[];
  because: BecauseShelf[];
}

const FOR_YOU_SIZE = 7;
const BECAUSE_SHELVES = 2;
const BECAUSE_SIZE = 6;
const MIN_BECAUSE_SIZE = 3;

/**
 * "For you" plus one shelf per main seed, without repeating a manga between shelves.
 * `isVisible` leaves out what is in the library, hidden or filtered; there are more
 * candidates than places, so the shelves fill up again.
 */
export function buildShelves(
  ranked: readonly RankedRecommendation[],
  seeds: readonly Seed[],
  media: ReadonlyMap<number, DiscoverMedia>,
  isVisible: (media: DiscoverMedia) => boolean,
): PersonalShelves {
  const visible = ranked.flatMap(({ id, reasons }) => {
    const item = media.get(id);
    return item && isVisible(item) ? [{ media: item, reasons }] : [];
  });
  const forYou = visible.slice(0, FOR_YOU_SIZE);
  const used = new Set(forYou.map((item) => item.media.id));
  const because: BecauseShelf[] = [];
  for (const seed of seeds) {
    if (because.length === BECAUSE_SHELVES) break;
    const items = visible
      .filter((item) => !used.has(item.media.id) && item.reasons.includes(seed.title))
      .slice(0, BECAUSE_SIZE)
      .map((item) => item.media);
    if (items.length < MIN_BECAUSE_SIZE) continue;
    for (const item of items) used.add(item.id);
    because.push({ title: seed.title, mediaId: seed.mediaId, items });
  }
  return { forYou, because };
}

/** "Por Solo Leveling y Tower of God" */
export function reasonLabel(reasons: readonly string[]): string {
  const [first, second] = reasons;
  if (!first) return '';
  if (!second) return `Por ${first}`;
  return reasons.length > 2 ? `Por ${first}, ${second} y ${reasons.length - 2} más` : `Por ${first} y ${second}`;
}

/** Suwayomi metadata shared by every device (web and Android). */
export const ANILIST_ID_META = 'lector.anilistId';
export const HIDDEN_MEDIA_PREFIX = 'lector.hidden.';
const RETRY_UNMATCHED_DAYS = 30;

/**
 * Value of the AniList id metadata of a manga. Not finding it is remembered too (with
 * the date), or it would be searched again on every visit.
 */
export function encodeAniListId(mediaId: number | null, nowSeconds: number): string {
  return mediaId === null ? `none:${Math.floor(nowSeconds / DAY_SECONDS)}` : String(mediaId);
}

/** The matched id, null if it is known not to be on AniList, undefined if it must be searched. */
export function decodeAniListId(value: string | undefined, nowSeconds: number): number | null | undefined {
  if (value === undefined) return undefined;
  if (value.startsWith('none:')) {
    const age = Math.floor(nowSeconds / DAY_SECONDS) - Number(value.slice('none:'.length));
    return age >= 0 && age < RETRY_UNMATCHED_DAYS ? null : undefined;
  }
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : undefined;
}

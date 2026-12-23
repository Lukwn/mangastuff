import { HttpError } from './errors.ts';
import { CONTENT_TYPES } from './files.ts';
import { detectFormat, isObject } from './validate.ts';

// MangaDex rejects requests that claim to be a browser.
const USER_AGENT = 'manga-reader/1.0';
const CONTENT_RATINGS = ['safe', 'suggestive', 'erotica'];
const AVOIDED_TAGS = new Set(['Official Colored', 'Fan Colored', 'Doujinshi', 'Self-Published']);
const LOCALES = ['es', 'es-la', 'en', 'ja'];
const COVER_PAGE_SIZE = 100;
const MAX_COVER_PAGES = 5;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const FILE_PATTERN = /^[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$/;
const NUMBER_PATTERN = /^\d+(\.\d+)?$/;

export interface Volume {
  volume: string;
  covers: { locale: string; imageUrl: string }[];
  /** First and last chapter in the volume, if known. */
  chapters: [number, number] | null;
}

export interface VolumeSourceOptions {
  apiUrl?: string;
  uploadsUrl?: string;
  now?: () => number;
  ttlMs?: number;
  timeoutMs?: number;
  maxEntries?: number;
}

export interface VolumeSource {
  find(anilistId: number, titles: string[]): Promise<Volume[]>;
  image(mangaDexId: string, file: string, size: 256 | 512 | null): Promise<{ bytes: Buffer; contentType: string }>;
}

interface Manga {
  id: string;
  originalLanguage: string | null;
  avoided: boolean;
}

const failure = () => new HttpError(502, 'MangaDex is not answering properly');

function parseManga(value: unknown, anilistId: number): Manga | null {
  if (!isObject(value) || typeof value.id !== 'string' || !ID_PATTERN.test(value.id)) return null;
  const { attributes } = value;
  if (!isObject(attributes) || !isObject(attributes.links) || attributes.links.al !== String(anilistId)) return null;
  const tags: unknown[] = Array.isArray(attributes.tags) ? attributes.tags : [];
  const avoided = tags.some((tag) => {
    const name = isObject(tag) && isObject(tag.attributes) ? tag.attributes.name : null;
    return isObject(name) && typeof name.en === 'string' && AVOIDED_TAGS.has(name.en);
  });
  const { originalLanguage } = attributes;
  return { id: value.id, originalLanguage: typeof originalLanguage === 'string' ? originalLanguage : null, avoided };
}

/**
 * Chapter range of each `wanted` volume, by volume number. The data has mistakes: a volume that does not
 * start after the previous one is left out, and one that runs into the next is cut short.
 */
function chapterRanges(volumes: unknown, wanted: ReadonlyMap<string, unknown>): Map<number, [number, number]> {
  // An empty result comes as an array.
  if (Array.isArray(volumes) && volumes.length === 0) return new Map();
  if (!isObject(volumes)) throw failure();

  const parsed: { volume: number; chapters: number[] }[] = [];
  for (const [volume, content] of Object.entries(volumes)) {
    if (!wanted.has(volume) || !isObject(content) || !isObject(content.chapters)) continue;
    const chapters = Object.keys(content.chapters)
      .filter((chapter) => NUMBER_PATTERN.test(chapter))
      .map(Number)
      .sort((a, b) => a - b);
    if (chapters.length > 0) parsed.push({ volume: Number(volume), chapters });
  }
  parsed.sort((a, b) => a.volume - b.volume);

  const kept: typeof parsed = [];
  for (const entry of parsed) {
    const previous = kept.at(-1);
    if (!previous || entry.chapters[0]! > previous.chapters[0]!) kept.push(entry);
  }
  return new Map(
    kept.map(({ volume, chapters }, index) => {
      const nextFirst = kept[index + 1]?.chapters[0] ?? Infinity;
      return [volume, [chapters[0]!, chapters.findLast((chapter) => chapter < nextFirst)!]];
    }),
  );
}

/** Reads the body, giving up as soon as it is too large. */
async function readLimited(response: Response): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.length;
    // Leaving the loop cancels the download.
    if (size > MAX_IMAGE_BYTES) throw failure();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Volume covers from MangaDex. */
export function createVolumeSource(options: VolumeSourceOptions = {}): VolumeSource {
  const {
    apiUrl = 'https://api.mangadex.org',
    uploadsUrl = 'https://uploads.mangadex.org',
    now = Date.now,
    ttlMs = 24 * 60 * 60 * 1000,
    timeoutMs = 10_000,
    maxEntries = 500,
  } = options;
  const api = apiUrl.replace(/\/+$/, '');
  const uploads = uploadsUrl.replace(/\/+$/, '');
  const cache = new Map<string, { volumes: Volume[]; expiresAt: number }>();
  const inFlight = new Map<string, Promise<Volume[]>>();

  function request(url: string): Promise<Response> {
    return fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
  }

  async function getJson(path: string, query?: URLSearchParams): Promise<Record<string, unknown>> {
    let body: unknown;
    try {
      const response = await request(`${api}${path}${query ? `?${query}` : ''}`);
      if (!response.ok) {
        await response.body?.cancel();
        throw failure();
      }
      body = await response.json();
    } catch {
      throw failure();
    }
    if (!isObject(body)) throw failure();
    return body;
  }

  async function findManga(anilistId: number, titles: string[]): Promise<Manga | null> {
    for (const title of titles) {
      const query = new URLSearchParams({ title, limit: '20', 'order[relevance]': 'desc' });
      for (const rating of CONTENT_RATINGS) query.append('contentRating[]', rating);
      const { data } = await getJson('/manga', query);
      if (!Array.isArray(data)) throw failure();
      const matches = data.flatMap((entry: unknown) => parseManga(entry, anilistId) ?? []);
      const match = matches.find((manga) => !manga.avoided) ?? matches[0];
      if (match) return match;
    }
    return null;
  }

  async function findCovers({ id, originalLanguage }: Manga): Promise<Map<string, Volume['covers']>> {
    const locales = new Set([...LOCALES, originalLanguage]);
    const covers = new Map<string, Volume['covers']>();
    let offset = 0;
    for (let page = 0; page < MAX_COVER_PAGES; page++) {
      const query = new URLSearchParams({
        'manga[]': id,
        limit: String(COVER_PAGE_SIZE),
        offset: String(offset),
        'order[volume]': 'asc',
      });
      const { data, total } = await getJson('/cover', query);
      if (!Array.isArray(data) || typeof total !== 'number') throw failure();
      for (const entry of data as unknown[]) {
        const attributes = isObject(entry) ? entry.attributes : null;
        if (!isObject(attributes)) continue;
        const { volume, locale, fileName } = attributes;
        if (typeof volume !== 'string' || !NUMBER_PATTERN.test(volume)) continue;
        if (typeof locale !== 'string' || !locales.has(locale)) continue;
        if (typeof fileName !== 'string' || !FILE_PATTERN.test(fileName)) continue;
        const editions = covers.get(volume) ?? [];
        editions.push({ locale, imageUrl: `/api/clips/volumes/${id}/${fileName}` });
        covers.set(volume, editions);
      }
      offset += data.length;
      if (data.length === 0 || offset >= total) break;
    }
    // "13.1" is another edition of volume 13, not a volume between 13 and 14.
    for (const [volume, editions] of covers) {
      const whole = covers.get(String(Math.floor(Number(volume))));
      if (!whole || whole === editions) continue;
      whole.push(...editions);
      covers.delete(volume);
    }
    return covers;
  }

  /** `complete` is false when the chapters could not be asked for: such an answer is not cached. */
  async function lookUp(anilistId: number, titles: string[]): Promise<{ volumes: Volume[]; complete: boolean }> {
    const manga = await findManga(anilistId, titles);
    if (!manga) return { volumes: [], complete: true };
    const covers = await findCovers(manga);
    let ranges = new Map<number, [number, number]>();
    let complete = true;
    if (covers.size > 0) {
      try {
        ranges = chapterRanges((await getJson(`/manga/${manga.id}/aggregate`)).volumes, covers);
      } catch {
        complete = false;
      }
    }
    const volumes = [...covers]
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([volume, editions]) => ({ volume, covers: editions, chapters: ranges.get(Number(volume)) ?? null }));
    return { volumes, complete };
  }

  return {
    async find(anilistId, titles) {
      // The titles are part of the key: other ones may find what these did not.
      const key = JSON.stringify([anilistId, titles]);
      const cached = cache.get(key);
      if (cached && cached.expiresAt > now()) return cached.volumes;

      let pending = inFlight.get(key);
      if (!pending) {
        pending = lookUp(anilistId, titles)
          .then(({ volumes, complete }) => {
            if (!complete) return volumes;
            cache.delete(key);
            cache.set(key, { volumes, expiresAt: now() + ttlMs });
            // Maps iterate in insertion order: the first key is the oldest.
            for (const oldest of cache.keys()) {
              if (cache.size <= maxEntries) break;
              cache.delete(oldest);
            }
            return volumes;
          })
          .finally(() => inFlight.delete(key));
        inFlight.set(key, pending);
      }
      return pending;
    },

    async image(mangaDexId, file, size) {
      // Both end up in a URL of a fixed host.
      if (!ID_PATTERN.test(mangaDexId) || !FILE_PATTERN.test(file)) throw new HttpError(404, 'Not found');
      let bytes: Buffer;
      try {
        const suffix = size === null ? '' : `.${size}.jpg`;
        const response = await request(`${uploads}/covers/${mangaDexId}/${file}${suffix}`);
        if (!response.ok) {
          await response.body?.cancel();
          throw response.status === 404 ? new HttpError(404, 'Not found') : failure();
        }
        bytes = await readLimited(response);
      } catch (error) {
        throw error instanceof HttpError ? error : failure();
      }
      const format = detectFormat(bytes);
      if (!format) throw failure();
      return { bytes, contentType: CONTENT_TYPES[format] };
    },
  };
}

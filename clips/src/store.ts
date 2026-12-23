import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { HttpError } from './errors.ts';
import { isObject, parseClipFields } from './validate.ts';
import type { ClipFields, ImageFormat } from './validate.ts';

// A deleted clipping stays on disk for a week: the daily backup only mirrors the files, so
// it must have had time to copy the `deletedAt` mark. Otherwise the backed up json would
// still say the clipping is alive, and a restore would bring it back.
export const PURGE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

export const MAX_CLIPS = 5000;

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const CONTENT_TYPES: Record<ImageFormat, string> = { webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png' };

/** What is saved in <id>.json. */
interface ClipRecord extends ClipFields {
  id: string;
  createdAt: number;
  format: ImageFormat;
  deletedAt?: number;
}

export interface Clip extends ClipFields {
  id: string;
  createdAt: number;
  imageUrl: string;
}

interface UserClips {
  records: Map<string, ClipRecord>;
  /** Tail of the chain of writes: they run one at a time. */
  queue: Promise<unknown>;
}

export interface StoreOptions {
  dataDir: string;
  maxClips?: number;
  now?: () => number;
}

function toClip(record: ClipRecord): Clip {
  const { format: _format, deletedAt: _deletedAt, ...clip } = record;
  return { ...clip, imageUrl: `/api/clips/${clip.id}/image` };
}

function parseRecord(json: string, id: string): ClipRecord {
  const value: unknown = JSON.parse(json);
  if (!isObject(value)) throw new Error('not an object');
  const { createdAt, format, deletedAt } = value;
  if (
    value.id !== id ||
    typeof createdAt !== 'number' ||
    (format !== 'webp' && format !== 'jpg' && format !== 'png') ||
    (deletedAt !== undefined && typeof deletedAt !== 'number')
  ) {
    throw new Error('unexpected content');
  }
  const record: ClipRecord = { ...parseClipFields(value), id, createdAt, format };
  if (deletedAt !== undefined) record.deletedAt = deletedAt;
  return record;
}

/** Readers see either the old file or the new one, never a half written one. */
async function writeAtomic(path: string, data: string | Buffer): Promise<void> {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, data, { flush: true });
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

function isMissing(error: unknown): boolean {
  return isObject(error) && error.code === 'ENOENT';
}

/** One folder per user, <id>.json + <id>.<format> per clipping, indexed in memory. */
export class ClipStore {
  readonly #dataDir: string;
  readonly #maxClips: number;
  readonly #now: () => number;
  readonly #users = new Map<number, Promise<UserClips>>();

  constructor({ dataDir, maxClips = MAX_CLIPS, now = Date.now }: StoreOptions) {
    this.#dataDir = dataDir;
    this.#maxClips = maxClips;
    this.#now = now;
  }

  async list(userId: number): Promise<Clip[]> {
    const { records } = await this.#user(userId);
    return [...records.values()]
      .filter((record) => record.deletedAt === undefined)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(toClip);
  }

  /**
   * With an `id` chosen by the client, adding again (a retry after a lost answer) writes nothing
   * and gives back what is there, even if it has been deleted since.
   */
  async add(
    userId: number,
    fields: ClipFields,
    image: { bytes: Buffer; format: ImageFormat },
    id?: string,
  ): Promise<{ clip: Clip; created: boolean }> {
    const user = await this.#user(userId);
    return this.#enqueue(user, async () => {
      const existing = id === undefined ? undefined : user.records.get(id);
      if (existing) return { clip: toClip(existing), created: false };

      let alive = 0;
      for (const record of user.records.values()) if (record.deletedAt === undefined) alive++;
      if (alive >= this.#maxClips) throw new HttpError(507, 'Limit of clips reached');

      const record: ClipRecord = { ...fields, id: id ?? randomUUID(), createdAt: this.#now(), format: image.format };
      await mkdir(this.#folder(userId), { recursive: true });
      // The image first: a json file must never point to a missing image.
      await writeAtomic(this.#imagePath(userId, record), image.bytes);
      await writeAtomic(this.#jsonPath(userId, record.id), JSON.stringify(record));
      user.records.set(record.id, record);
      return { clip: toClip(record), created: true };
    });
  }

  /** Soft delete; deleting twice keeps the first date. */
  async remove(userId: number, id: string): Promise<void> {
    const user = await this.#user(userId);
    await this.#enqueue(user, async () => {
      const record = this.#find(user, id);
      if (record.deletedAt !== undefined) return;
      const deleted = { ...record, deletedAt: this.#now() };
      await writeAtomic(this.#jsonPath(userId, id), JSON.stringify(deleted));
      user.records.set(id, deleted);
    });
  }

  async restore(userId: number, id: string): Promise<Clip> {
    const user = await this.#user(userId);
    return this.#enqueue(user, async () => {
      const record = this.#find(user, id);
      if (record.deletedAt === undefined) return toClip(record);
      const { deletedAt: _deletedAt, ...restored } = record;
      await writeAtomic(this.#jsonPath(userId, id), JSON.stringify(restored));
      user.records.set(id, restored);
      return toClip(restored);
    });
  }

  async image(userId: number, id: string): Promise<{ bytes: Buffer; contentType: string }> {
    const user = await this.#user(userId);
    const record = this.#find(user, id);
    if (record.deletedAt !== undefined) throw new HttpError(404, 'Not found');
    try {
      return { bytes: await readFile(this.#imagePath(userId, record)), contentType: CONTENT_TYPES[record.format] };
    } catch (error) {
      if (isMissing(error)) throw new HttpError(404, 'Not found');
      throw error;
    }
  }

  /** Purges every user with a folder, including those not seen since the start. */
  async purgeAll(): Promise<void> {
    let names: string[];
    try {
      names = await readdir(this.#dataDir);
    } catch (error) {
      if (isMissing(error)) return;
      throw error;
    }
    for (const name of names) {
      if (!/^(0|[1-9]\d*)$/.test(name)) continue;
      const userId = Number(name);
      const user = await this.#user(userId);
      await this.#enqueue(user, () => this.#purge(userId, user.records));
    }
  }

  #find(user: UserClips, id: string): ClipRecord {
    const record = user.records.get(id);
    if (!record) throw new HttpError(404, 'Not found');
    return record;
  }

  #enqueue<T>(user: UserClips, task: () => Promise<T>): Promise<T> {
    const result = user.queue.then(task);
    user.queue = result.catch(() => {});
    return result;
  }

  /** The promise is cached, not its result, so that simultaneous first requests share one load. */
  #user(userId: number): Promise<UserClips> {
    let user = this.#users.get(userId);
    if (!user) {
      user = this.#load(userId);
      this.#users.set(userId, user);
      // A failed load is tried again on the next request.
      user.catch(() => this.#users.delete(userId));
    }
    return user;
  }

  async #load(userId: number): Promise<UserClips> {
    const folder = this.#folder(userId);
    const records = new Map<string, ClipRecord>();
    let names: string[] = [];
    try {
      names = await readdir(folder);
    } catch (error) {
      if (!isMissing(error)) throw error;
    }
    const files = new Set(names);

    for (const name of names) {
      // Left over by a write that was interrupted; nothing is being written yet.
      if (name.endsWith('.tmp')) {
        await rm(join(folder, name), { force: true });
        continue;
      }
      const id = name.endsWith('.json') ? name.slice(0, -'.json'.length) : '';
      if (!UUID_PATTERN.test(id)) continue;
      try {
        const record = parseRecord(await readFile(join(folder, name), 'utf8'), id);
        // A purge interrupted half way leaves a deleted record without its image.
        if (record.deletedAt === undefined && !files.has(`${id}.${record.format}`)) {
          throw new Error('its image is missing');
        }
        records.set(id, record);
      } catch (error) {
        console.warn(`Ignoring ${join(folder, name)}: ${error instanceof Error ? error.message : 'unreadable'}`);
      }
    }

    await this.#purge(userId, records);
    return { records, queue: Promise.resolve() };
  }

  async #purge(userId: number, records: Map<string, ClipRecord>): Promise<void> {
    const limit = this.#now() - PURGE_AFTER_MS;
    for (const record of records.values()) {
      if (record.deletedAt === undefined || record.deletedAt > limit) continue;
      try {
        // The image first: if this stops half way, the json is still there to try again.
        await rm(this.#imagePath(userId, record), { force: true });
        await rm(this.#jsonPath(userId, record.id), { force: true });
        records.delete(record.id);
      } catch (error) {
        console.warn(`Could not purge clip ${record.id}: ${error instanceof Error ? error.message : 'unknown error'}`);
      }
    }
  }

  #folder(userId: number): string {
    return join(this.#dataDir, String(userId));
  }

  #jsonPath(userId: number, id: string): string {
    return join(this.#folder(userId), `${id}.json`);
  }

  #imagePath(userId: number, record: ClipRecord): string {
    return join(this.#folder(userId), `${record.id}.${record.format}`);
  }
}

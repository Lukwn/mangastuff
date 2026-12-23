import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { HttpError } from './errors.ts';
import { CONTENT_TYPES, isMissing, writeAtomic } from './files.ts';
import type { ImageFormat } from './validate.ts';

export const MAX_COVERS = 2000;
export const MAX_COVER_BYTES = 1024 * 1024;

const FORMATS = Object.keys(CONTENT_TYPES) as ImageFormat[];
const FILE_PATTERN = /^([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.(?:webp|jpg|png)$/;

export interface CoverStoreOptions {
  dataDir: string;
  maxCovers?: number;
}

/**
 * Own covers: <dataDir>/<userId>/covers/<id>.<format>, nothing else. They are never edited or
 * deleted: which one a manga uses is kept by Suwayomi.
 */
export class CoverStore {
  readonly #dataDir: string;
  readonly #maxCovers: number;
  /** Tail of the chain of writes of each user: they run one at a time. */
  readonly #queues = new Map<number, Promise<unknown>>();

  constructor({ dataDir, maxCovers = MAX_COVERS }: CoverStoreOptions) {
    this.#dataDir = dataDir;
    this.#maxCovers = maxCovers;
  }

  /** Adding an `id` that already exists (a retry after a lost answer) writes nothing. */
  add(
    userId: number,
    image: { bytes: Buffer; format: ImageFormat },
    id: string = randomUUID(),
  ): Promise<{ id: string; created: boolean }> {
    const result = (this.#queues.get(userId) ?? Promise.resolve()).then(async () => {
      const folder = this.#folder(userId);
      await mkdir(folder, { recursive: true });
      const ids = (await readdir(folder)).flatMap((name) => FILE_PATTERN.exec(name)?.[1] ?? []);
      if (ids.includes(id)) return { id, created: false };
      if (ids.length >= this.#maxCovers) throw new HttpError(507, 'Limit of covers reached');
      await writeAtomic(join(folder, `${id}.${image.format}`), image.bytes);
      return { id, created: true };
    });
    this.#queues.set(userId, result.catch(() => {}));
    return result;
  }

  async image(userId: number, id: string): Promise<{ bytes: Buffer; contentType: string }> {
    for (const format of FORMATS) {
      try {
        const bytes = await readFile(join(this.#folder(userId), `${id}.${format}`));
        return { bytes, contentType: CONTENT_TYPES[format] };
      } catch (error) {
        if (!isMissing(error)) throw error;
      }
    }
    throw new HttpError(404, 'Not found');
  }

  #folder(userId: number): string {
    return join(this.#dataDir, String(userId), 'covers');
  }
}

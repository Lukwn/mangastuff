import { createServer } from 'node:http';
import type { IncomingMessage, OutgoingHttpHeaders, Server, ServerResponse } from 'node:http';
import { createAuthenticator } from './auth.ts';
import type { AuthOptions } from './auth.ts';
import { CoverStore, MAX_COVER_BYTES } from './covers.ts';
import type { CoverStoreOptions } from './covers.ts';
import { HttpError } from './errors.ts';
import { ClipStore, UUID_PATTERN } from './store.ts';
import type { StoreOptions } from './store.ts';
import { isObject, MAX_BODY_BYTES, parseClipFields, parseImage } from './validate.ts';
import { createVolumeSource } from './volumes.ts';
import type { VolumeSourceOptions } from './volumes.ts';

const COOKIE_NAME = 'suwayomi-server-token';
// Past this, an oversized upload is cut off instead of being read to answer 413.
const MAX_DRAINED_BYTES = 4 * MAX_BODY_BYTES;
const MAX_TITLES = 5;
const MAX_TITLE_LENGTH = 300;

export type ServerOptions = AuthOptions &
  StoreOptions &
  CoverStoreOptions & { volumes?: VolumeSourceOptions };

function send(res: ServerResponse, status: number, headers: OutgoingHttpHeaders, body?: Buffer | string): void {
  res.writeHead(status, {
    'X-Content-Type-Options': 'nosniff',
    ...(body === undefined ? {} : { 'Content-Length': Buffer.byteLength(body) }),
    ...headers,
  });
  res.end(body);
}

function sendJson(res: ServerResponse, status: number, value: unknown, headers: OutgoingHttpHeaders = {}): void {
  send(
    res,
    status,
    { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
    JSON.stringify(value),
  );
}

/** For images that never change under their URL. */
function sendImage(res: ServerResponse, { bytes, contentType }: { bytes: Buffer; contentType: string }): void {
  send(
    res,
    200,
    {
      'Content-Type': contentType,
      'Cache-Control': 'private, max-age=31536000, immutable',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
    bytes,
  );
}

function cookieToken(header: string | undefined): string | null {
  for (const part of header?.split(';') ?? []) {
    const separator = part.indexOf('=');
    if (separator > 0 && part.slice(0, separator).trim() === COOKIE_NAME) {
      return part.slice(separator + 1).trim();
    }
  }
  return null;
}

/**
 * The cookie only counts for reading (it is how <img> authenticates): the browser sends it
 * on its own, so accepting it for writing would let other sites write.
 */
function requestToken(req: IncomingMessage): string | null {
  const { authorization } = req.headers;
  if (authorization !== undefined) {
    const token = /^Bearer +(\S+)$/i.exec(authorization)?.[1];
    if (!token) throw new HttpError(401, 'Unauthorized');
    return token;
  }
  const cookie = cookieToken(req.headers.cookie);
  if (cookie === null) return null;
  if (req.method !== 'GET') throw new HttpError(401, 'Unauthorized');
  if (cookie === '') return null;
  try {
    return decodeURIComponent(cookie);
  } catch {
    throw new HttpError(401, 'Unauthorized');
  }
}

/** A cross-site form cannot send this type, so it cannot write. */
function requireJson(req: IncomingMessage): void {
  const type = req.headers['content-type']?.split(';', 1)[0]?.trim().toLowerCase();
  if (type !== 'application/json') throw new HttpError(415, 'Expected application/json');
}

/** Reads the body, counting as it arrives: Content-Length may be absent or lie. */
function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size <= MAX_BODY_BYTES) chunks.push(chunk);
      else chunks.length = 0;
      if (size > MAX_DRAINED_BYTES) req.destroy();
    });
    req.on('end', () => {
      // Answering only once it has all arrived, so that the client can read the answer.
      if (size > MAX_BODY_BYTES) reject(new HttpError(413, 'Body too large'));
      else resolve(Buffer.concat(chunks));
    });
    req.on('error', reject);
    req.on('close', () => reject(new HttpError(400, 'Incomplete body')));
  });
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const body = await readBody(req);
  try {
    return JSON.parse(body.toString('utf8')) as unknown;
  } catch {
    throw new HttpError(400, 'Invalid JSON');
  }
}

/** Checked before the id gets anywhere near a path. */
function optionalId(body: unknown): string | undefined {
  const id = isObject(body) ? body.id : undefined;
  if (id !== undefined && (typeof id !== 'string' || !UUID_PATTERN.test(id))) {
    throw new HttpError(400, 'Invalid id');
  }
  return id;
}

function volumeQuery(query: URLSearchParams): { anilistId: number; titles: string[] } {
  const anilist = query.get('anilist') ?? '';
  const anilistId = Number(anilist);
  if (!/^[1-9]\d*$/.test(anilist) || !Number.isSafeInteger(anilistId)) throw new HttpError(400, 'Invalid anilist');
  const titles = query.getAll('title').map((title) => title.trim());
  if (
    titles.length === 0 ||
    titles.length > MAX_TITLES ||
    titles.some((title) => title === '' || title.length > MAX_TITLE_LENGTH)
  ) {
    throw new HttpError(400, 'Invalid title');
  }
  return { anilistId, titles };
}

export function createClipServer(options: ServerOptions): { server: Server; store: ClipStore } {
  const authenticate = createAuthenticator(options);
  const store = new ClipStore(options);
  const covers = new CoverStore(options);
  const volumes = createVolumeSource({ now: options.now, ...options.volumes });

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    // The raw path: no normalisation of dot segments or escapes.
    const path = req.url?.split('?', 1)[0] ?? '';
    const method = req.method ?? '';
    const allow = (...methods: string[]): boolean => {
      if (methods.includes(method)) return true;
      sendJson(res, 405, { error: 'Method not allowed' }, { Allow: methods.join(', ') });
      return false;
    };
    const user = () => authenticate(requestToken(req));

    if (path === '/health') {
      if (allow('GET')) sendJson(res, 200, { status: 'ok' });
      return;
    }

    if (path === '/api/clips') {
      if (!allow('GET', 'POST')) return;
      const userId = await user();
      if (method === 'GET') {
        sendJson(res, 200, { clips: await store.list(userId) });
        return;
      }
      requireJson(req);
      const body = await readJson(req);
      const fields = parseClipFields(body);
      const image = parseImage((body as Record<string, unknown>).image);
      const { clip, created } = await store.add(userId, fields, image, optionalId(body));
      // 200 when the id was already there: nothing has been created.
      sendJson(res, created ? 201 : 200, clip);
      return;
    }

    // These go before the routes of a clipping, whose ids would match them too.
    if (path === '/api/clips/covers') {
      if (!allow('POST')) return;
      const userId = await user();
      requireJson(req);
      const body = await readJson(req);
      if (!isObject(body)) throw new HttpError(400, 'Expected a JSON object');
      const image = parseImage(body.image, MAX_COVER_BYTES);
      const { id, created } = await covers.add(userId, image, optionalId(body));
      sendJson(res, created ? 201 : 200, { id, imageUrl: `/api/clips/covers/${id}` });
      return;
    }

    const cover = /^\/api\/clips\/covers\/([^/]+)$/.exec(path);
    if (cover) {
      if (!allow('GET')) return;
      const userId = await user();
      const id = cover[1] ?? '';
      if (!UUID_PATTERN.test(id)) throw new HttpError(404, 'Not found');
      sendImage(res, await covers.image(userId, id));
      return;
    }

    // Only for signed in users, so that this is not an open proxy.
    if (path === '/api/clips/volumes') {
      if (!allow('GET')) return;
      await user();
      const { anilistId, titles } = volumeQuery(new URLSearchParams(req.url?.slice(path.length + 1)));
      sendJson(res, 200, { volumes: await volumes.find(anilistId, titles) });
      return;
    }

    const volumeImage = /^\/api\/clips\/volumes\/([^/]+)\/([^/]+)$/.exec(path);
    if (volumeImage) {
      if (!allow('GET')) return;
      await user();
      const size = new URLSearchParams(req.url?.slice(path.length + 1)).get('size');
      if (size !== null && size !== '256' && size !== '512') throw new HttpError(400, 'Invalid size');
      const [, mangaDexId = '', file = ''] = volumeImage;
      sendImage(res, await volumes.image(mangaDexId, file, size === null ? null : size === '256' ? 256 : 512));
      return;
    }

    const match = /^\/api\/clips\/([^/]+)(\/image|\/restore)?$/.exec(path);
    if (!match) throw new HttpError(404, 'Not found');
    const [, id = '', action] = match;
    if (!allow(action === '/image' ? 'GET' : action === '/restore' ? 'POST' : 'DELETE')) return;
    const userId = await user();
    if (action === '/restore') requireJson(req);
    // Checked before the id gets anywhere near a path.
    if (!UUID_PATTERN.test(id)) throw new HttpError(404, 'Not found');

    if (action === '/image') {
      sendImage(res, await store.image(userId, id));
    } else if (action === '/restore') {
      sendJson(res, 200, await store.restore(userId, id));
    } else {
      await store.remove(userId, id);
      send(res, 204, { 'Cache-Control': 'no-store' });
    }
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((error: unknown) => {
      if (res.headersSent || res.destroyed) {
        res.destroy();
      } else if (error instanceof HttpError) {
        sendJson(res, error.status, { error: error.message });
      } else {
        console.error('Request failed:', error);
        sendJson(res, 500, { error: 'Internal error' });
      }
    });
  });
  server.headersTimeout = 10_000;
  server.requestTimeout = 120_000;
  // Longer than the two minutes Caddy keeps idle connections, so it never reuses a closed one.
  server.keepAliveTimeout = 150_000;

  return { server, store };
}

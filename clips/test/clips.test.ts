import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, before, beforeEach, describe, test } from 'node:test';
import { createClipServer } from '../src/server.ts';
import type { ServerOptions } from '../src/server.ts';
import type { Clip, ClipStore } from '../src/store.ts';
import { PURGE_AFTER_MS } from '../src/store.ts';

const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('png body')]);
const JPEG = Buffer.from('ffd8ffe000104a464946', 'hex');
const WEBP = Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1');

const clipBody = (extra: Record<string, unknown> = {}) => ({
  mangaId: 12,
  mangaTitle: '  Berserk  ',
  chapterId: 34,
  chapterName: 'Chapter 1',
  page: 2,
  pageCount: 10,
  area: { x: 0.1, y: 0.2, width: 0.5, height: 0.25 },
  width: 640,
  height: 360,
  image: PNG.toString('base64'),
  ...extra,
});

function listen(server: Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`));
  });
}

async function close(server: Server): Promise<void> {
  if (!server.listening) return;
  server.close();
  server.closeAllConnections();
  await once(server, 'close');
}

// --- Fake Suwayomi: the token "user-<n>" is user n. ---
let suwayomiUrl = '';
let lookups: (string | undefined)[] = [];
let anonymousUser: number | null = null;
let mode: 'normal' | 'http401' | 'broken' | 'error' = 'normal';
let delayMs = 0;

const suwayomi = createServer((req, res) => {
  let body = '';
  req.on('data', (chunk: Buffer) => (body += chunk.toString()));
  req.on('end', () => {
    assert.equal(req.url, '/api/graphql');
    assert.equal(body, JSON.stringify({ query: 'query CurrentUser { user { id username } }' }));
    const { authorization } = req.headers;
    lookups.push(authorization);
    setTimeout(() => {
      if (mode === 'http401') return void res.writeHead(401).end();
      if (mode === 'broken') return void res.end('<html>nope</html>');
      if (mode === 'error') return void res.end(JSON.stringify({ errors: [{ message: 'Database is on fire' }] }));
      const match = /^Bearer user-(\d+)$/.exec(authorization ?? '');
      const id = match ? Number(match[1]) : authorization === undefined ? anonymousUser : null;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify(
          id === null
            ? { errors: [{ message: 'Exception while fetching data: suwayomi.UnauthorizedException\n\tat x' }] }
            : { data: { user: { id, username: `u${id}` } } },
        ),
      );
    }, delayMs);
  });
});

// --- The service under test. ---
let dataDir = '';
let url = '';
let server: Server;
let store: ClipStore;
let clock = 0;

async function start(extra: Partial<ServerOptions> = {}): Promise<void> {
  ({ server, store } = createClipServer({ suwayomiUrl, dataDir, now: () => clock, ...extra }));
  url = await listen(server);
}

async function restart(extra: Partial<ServerOptions> = {}): Promise<void> {
  await close(server);
  await start(extra);
}

interface CallOptions {
  method?: string;
  token?: string | null;
  cookie?: string;
  body?: unknown;
  type?: string;
}

function call(path: string, { method = 'GET', token = 'user-1', cookie, body, type }: CallOptions = {}) {
  const headers: Record<string, string> = {};
  if (token !== null) headers.Authorization = `Bearer ${token}`;
  if (cookie !== undefined) headers.Cookie = cookie;
  if (body !== undefined) headers['Content-Type'] = type ?? 'application/json';
  else if (type !== undefined) headers['Content-Type'] = type;
  return fetch(url + path, {
    method,
    headers,
    body: body === undefined ? null : typeof body === 'string' ? body : JSON.stringify(body),
  });
}

async function create(options: CallOptions = {}): Promise<Clip> {
  const response = await call('/api/clips', { method: 'POST', body: clipBody(), ...options });
  assert.equal(response.status, 201, await response.clone().text());
  return (await response.json()) as Clip;
}

async function list(token = 'user-1'): Promise<Clip[]> {
  const response = await call('/api/clips', { token });
  assert.equal(response.status, 200);
  return ((await response.json()) as { clips: Clip[] }).clips;
}

const restore = (id: string, token = 'user-1') =>
  call(`/api/clips/${id}/restore`, { method: 'POST', type: 'application/json', token });
const remove = (id: string, token = 'user-1') => call(`/api/clips/${id}`, { method: 'DELETE', token });

/** A path sent verbatim: fetch would normalise dot segments. */
function rawStatus(path: string, method = 'GET'): Promise<number> {
  const { port } = server.address() as AddressInfo;
  return new Promise((resolve, reject) => {
    request({ host: '127.0.0.1', port, path, method, headers: { Authorization: 'Bearer user-1' } }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    })
      .on('error', reject)
      .end();
  });
}

before(async () => {
  suwayomiUrl = await listen(suwayomi);
});
after(() => close(suwayomi));

beforeEach(async () => {
  lookups = [];
  anonymousUser = null;
  mode = 'normal';
  delayMs = 0;
  clock = 1_700_000_000_000;
  dataDir = await mkdtemp(join(tmpdir(), 'clips-'));
  await start();
});
afterEach(async () => {
  await close(server);
  await rm(dataDir, { recursive: true, force: true });
});

describe('clips', () => {
  test('full round trip, also after a restart', async () => {
    const first = await create({ body: clipBody({ userId: 99, extra: 'ignored', createdAt: 1 }) });
    clock += 1000;
    const second = await create({ body: clipBody({ image: WEBP.toString('base64') }) });

    assert.match(first.id, /^[0-9a-f-]{36}$/);
    assert.deepEqual(first, {
      id: first.id,
      mangaId: 12,
      mangaTitle: 'Berserk',
      chapterId: 34,
      chapterName: 'Chapter 1',
      page: 2,
      pageCount: 10,
      area: { x: 0.1, y: 0.2, width: 0.5, height: 0.25 },
      width: 640,
      height: 360,
      createdAt: 1_700_000_000_000,
      imageUrl: `/api/clips/${first.id}/image`,
    });
    const listed = await call('/api/clips');
    assert.equal(listed.headers.get('cache-control'), 'no-store');

    await restart();
    assert.deepEqual(await list(), [second, first]);

    const image = await call(first.imageUrl);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get('content-type'), 'image/png');
    assert.equal(image.headers.get('cache-control'), 'private, max-age=31536000, immutable');
    assert.equal(image.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(image.headers.get('content-security-policy'), "default-src 'none'; sandbox");
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), PNG);
    assert.equal((await call(second.imageUrl)).headers.get('content-type'), 'image/webp');

    const jpeg = await create({ body: clipBody({ image: JPEG.toString('base64') }) });
    assert.equal((await call(jpeg.imageUrl)).headers.get('content-type'), 'image/jpeg');
    assert.deepEqual(
      (await readdir(join(dataDir, '1'))).filter((name) => name.startsWith(jpeg.id)).sort(),
      [`${jpeg.id}.jpg`, `${jpeg.id}.json`],
    );
  });

  test('users cannot see or touch each other', async () => {
    const clip = await create();
    assert.deepEqual(await list('user-2'), []);
    assert.equal((await call(clip.imageUrl, { token: 'user-2' })).status, 404);
    assert.equal((await remove(clip.id, 'user-2')).status, 404);
    assert.equal((await restore(clip.id, 'user-2')).status, 404);
    assert.equal((await list()).length, 1);
  });

  test('posting an id again writes nothing, also for a deleted clip', async () => {
    const id = '11111111-2222-4333-8444-555555555555';
    const post = (extra: Record<string, unknown> = {}, token = 'user-1') =>
      call('/api/clips', { method: 'POST', token, body: clipBody({ id, ...extra }) });
    await restart({ maxClips: 1 });

    const first = await post();
    assert.equal(first.status, 201);
    const clip = (await first.json()) as Clip;
    assert.equal(clip.id, id);

    // Even with the limit reached, and after a restart.
    await restart({ maxClips: 1 });
    clock += 1000;
    const again = await post({ mangaTitle: 'Other', image: WEBP.toString('base64') });
    assert.equal(again.status, 200);
    assert.deepEqual(await again.json(), clip);
    assert.deepEqual(await list(), [clip]);
    assert.deepEqual((await readdir(join(dataDir, '1'))).sort(), [`${id}.json`, `${id}.png`]);

    // Another user has a folder of its own.
    assert.equal((await post({}, 'user-2')).status, 201);
    assert.equal((await list('user-2')).length, 1);

    await remove(id);
    assert.equal((await post()).status, 200);
    assert.deepEqual(await list(), []);
  });

  test('rejects an id that is not a lowercase UUID v4', async () => {
    const ids = ['mine', '', null, 7, '../x', '11111111-2222-1333-8444-555555555555', 'AAAAAAAA-2222-4333-8444-555555555555'];
    for (const id of ids) {
      const response = await call('/api/clips', { method: 'POST', body: clipBody({ id }) });
      assert.equal(response.status, 400, String(id));
    }
    assert.deepEqual(await list(), []);
  });

  test('the cookie is accepted for reading only', async () => {
    const clip = await create();
    const cookie = 'other=1; suwayomi-server-token=user%2D1';
    assert.equal((await call(clip.imageUrl, { token: null, cookie })).status, 200);
    assert.equal((await call('/api/clips', { token: null, cookie })).status, 200);
    assert.equal(lookups.at(-1), 'Bearer user-1');

    // Even where Suwayomi would let an anonymous request in.
    anonymousUser = 1;
    const writes = [
      await call('/api/clips', { method: 'POST', token: null, cookie, body: clipBody() }),
      await call(`/api/clips/${clip.id}`, { method: 'DELETE', token: null, cookie }),
      await call(`/api/clips/${clip.id}/restore`, { method: 'POST', token: null, cookie, type: 'application/json' }),
    ];
    assert.deepEqual(writes.map((response) => response.status), [401, 401, 401]);
    assert.equal((await list()).length, 1);
    // With the header, the cookie the browser adds is simply ignored.
    assert.equal((await call(`/api/clips/${clip.id}`, { method: 'DELETE', cookie })).status, 204);
  });

  test('without a token Suwayomi decides', async () => {
    const denied = await call('/api/clips', { token: null });
    assert.equal(denied.status, 401);
    assert.deepEqual(await denied.json(), { error: 'Unauthorized' });
    assert.equal(lookups.at(-1), undefined);
    anonymousUser = 1;
    const clip = await create({ token: null });
    assert.deepEqual(await list(), [clip]);
  });

  test('unauthorized, as a GraphQL error or as a status', async () => {
    assert.equal((await call('/api/clips', { token: 'wrong' })).status, 401);
    assert.equal((await call('/api/clips', { method: 'POST', token: 'wrong', body: clipBody() })).status, 401);
    mode = 'http401';
    assert.equal((await call('/api/clips', { token: 'user-3' })).status, 401);
    const basic = await fetch(`${url}/api/clips`, { headers: { Authorization: 'Basic abc' } });
    assert.equal(basic.status, 401);
  });

  test('502 when Suwayomi does not answer properly, and failures are not cached', async () => {
    for (const failure of ['broken', 'error'] as const) {
      mode = failure;
      assert.equal((await call('/api/clips')).status, 502);
    }
    mode = 'normal';
    delayMs = 500;
    await restart({ timeoutMs: 50 });
    assert.equal((await call('/api/clips')).status, 502);
    delayMs = 0;
    assert.equal((await call('/api/clips')).status, 200);
    await restart({ suwayomiUrl: 'http://127.0.0.1:1' });
    assert.equal((await call('/api/clips')).status, 502);
  });

  test('token lookups are shared and cached for a minute', async () => {
    delayMs = 50;
    const clips = await Promise.all(Array.from({ length: 30 }, () => call('/api/clips')));
    assert.ok(clips.every((response) => response.status === 200));
    assert.equal(lookups.length, 1);
    await list();
    assert.equal(lookups.length, 1);
    clock += 60_001;
    await list();
    assert.equal(lookups.length, 2);
  });

  test('the token cache is bounded', async () => {
    await restart({ maxEntries: 2 });
    for (const token of ['user-1', 'user-2', 'user-3', 'user-3', 'user-2', 'user-1']) await list(token);
    assert.equal(lookups.length, 4);
  });

  test('delete, restore and purge', async () => {
    const clip = await create();
    assert.equal((await remove(clip.id)).status, 204);
    assert.equal((await remove(clip.id)).status, 204);
    assert.deepEqual(await list(), []);
    assert.equal((await call(clip.imageUrl)).status, 404);

    const restored = await restore(clip.id);
    assert.equal(restored.status, 200);
    assert.deepEqual(await restored.json(), clip);
    assert.equal((await restore(clip.id)).status, 200);
    assert.equal((await restore('00000000-0000-4000-8000-000000000000')).status, 404);
    assert.equal((await remove('00000000-0000-4000-8000-000000000000')).status, 404);

    // Kept for a week, then purged by the daily timer.
    assert.equal((await remove(clip.id)).status, 204);
    clock += PURGE_AFTER_MS - 1;
    await store.purgeAll();
    await restart();
    await list();
    assert.equal((await readdir(join(dataDir, '1'))).length, 2);
    clock += 2;
    await store.purgeAll();
    assert.deepEqual(await readdir(join(dataDir, '1')), []);
    assert.equal((await restore(clip.id)).status, 404);
  });

  test('purges when the index of a user is loaded', async () => {
    const clip = await create();
    await remove(clip.id);
    clock += PURGE_AFTER_MS + 1;
    await restart();
    assert.deepEqual(await list(), []);
    assert.deepEqual(await readdir(join(dataDir, '1')), []);
  });

  test('rejects invalid clips', async () => {
    const invalid: Record<string, unknown>[] = [
      { image: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64') },
      { image: Buffer.from('GIF89a......').toString('base64') },
      { image: `data:image/png;base64,${PNG.toString('base64')}` },
      { image: `${PNG.toString('base64')}\n` },
      { image: '' },
      { image: undefined },
      { mangaId: -1 },
      { chapterId: 1.5 },
      { chapterId: '34' },
      { page: 10 },
      { page: -1 },
      { pageCount: 0 },
      { mangaTitle: '   ' },
      { chapterName: 'x'.repeat(501) },
      { area: { x: 0.6, y: 0, width: 0.5, height: 1 } },
      { area: { x: -0.1, y: 0, width: 0.5, height: 1 } },
      { area: { x: 0, y: 0, width: 0, height: 1 } },
      { area: { x: 0, y: 0, width: 1 } },
      { width: 0 },
      { height: 20_001 },
    ];
    for (const extra of invalid) {
      const response = await call('/api/clips', { method: 'POST', body: clipBody(extra) });
      assert.equal(response.status, 400, JSON.stringify(extra).slice(0, 100));
      assert.equal(typeof ((await response.json()) as { error: unknown }).error, 'string');
    }
    for (const body of ['not json', '[]', 'null']) {
      assert.equal((await call('/api/clips', { method: 'POST', body })).status, 400, body);
    }
    // Rounding errors are tolerated.
    await create({ body: clipBody({ area: { x: 0.5, y: -1e-7, width: 0.5000001, height: 1 } }) });
    assert.equal((await list()).length, 1);
  });

  test('rejects other content types, so that forms cannot write', async () => {
    const clip = await create();
    for (const type of ['text/plain', 'application/x-www-form-urlencoded']) {
      assert.equal((await call('/api/clips', { method: 'POST', body: clipBody(), type })).status, 415);
    }
    assert.equal((await call(`/api/clips/${clip.id}/restore`, { method: 'POST' })).status, 415);
    await create({ type: 'application/json; charset=utf-8' });
  });

  test('rejects oversized bodies and images', async () => {
    const huge = 'x'.repeat(6 * 1024 * 1024 + 1);
    assert.equal((await call('/api/clips', { method: 'POST', body: huge })).status, 413);

    // Chunked, without a Content-Length to trust.
    const chunked = await new Promise<number>((resolve, reject) => {
      const headers = { Authorization: 'Bearer user-1', 'Content-Type': 'application/json' };
      const upload = request(`${url}/api/clips`, { method: 'POST', headers }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      upload.on('error', reject);
      for (let i = 0; i < 7; i++) upload.write(Buffer.alloc(1024 * 1024, 'x'));
      upload.end();
    });
    assert.equal(chunked, 413);

    const image = Buffer.concat([PNG, Buffer.alloc(4 * 1024 * 1024)]).toString('base64');
    assert.equal((await call('/api/clips', { method: 'POST', body: clipBody({ image }) })).status, 413);
    assert.deepEqual(await list(), []);
  });

  test('rejects unknown paths, methods and traversal ids', async () => {
    await create();
    for (const id of ['..%2f..%2fetc', '%2e%2e', '..', 'abc', '00000000-0000-4000-8000-00000000000Z']) {
      assert.equal(await rawStatus(`/api/clips/${id}/image`), 404, id);
      assert.equal(await rawStatus(`/api/clips/${id}`, 'DELETE'), 404, id);
    }
    for (const path of ['/api/clips/', '/api/clipsfoo', '/api/clips/a/b', '/']) {
      assert.equal(await rawStatus(path), 404, path);
    }
    const put = await call('/api/clips', { method: 'PUT' });
    assert.equal(put.status, 405);
    assert.equal(put.headers.get('allow'), 'GET, POST');
    assert.equal(await rawStatus('/api/clips/abc'), 405);
  });

  test('health needs no token', async () => {
    assert.equal((await call('/health', { token: null })).status, 200);
    assert.equal(lookups.length, 0);
  });

  test('ignores broken files', async (context) => {
    const warn = context.mock.method(console, 'warn', () => {});
    const clip = await create();
    const folder = join(dataDir, '1');
    await writeFile(join(folder, '11111111-1111-4111-8111-111111111111.json'), '{ half');
    await writeFile(join(folder, '22222222-2222-4222-8222-222222222222.json'), '{"id":"other"}');
    await writeFile(join(folder, 'notes.json'), 'x');
    await writeFile(join(folder, 'leftover.json.1.tmp'), 'x');
    await restart();
    assert.deepEqual(await list(), [clip]);
    assert.equal(warn.mock.callCount(), 2);
    assert.ok(!(await readdir(folder)).includes('leftover.json.1.tmp'));
  });

  test('a storage failure is a 500 without details', async (context) => {
    context.mock.method(console, 'error', () => {});
    // A file where the user's folder should be.
    await mkdir(dataDir, { recursive: true });
    await writeFile(join(dataDir, '1'), 'x');
    const response = await call('/api/clips', { method: 'POST', body: clipBody() });
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), { error: 'Internal error' });
  });

  test('concurrent posts and simultaneous first loads lose nothing', async () => {
    await create();
    await restart();
    const created = await Promise.all(Array.from({ length: 20 }, () => create()));
    assert.equal(new Set(created.map((clip) => clip.id)).size, 20);
    assert.equal((await list()).length, 21);
    await restart();
    assert.equal((await list()).length, 21);
  });

  test('limits the clips of each user, even when posted at once', async () => {
    await restart({ maxClips: 2 });
    const statuses = await Promise.all(
      Array.from({ length: 4 }, async () => (await call('/api/clips', { method: 'POST', body: clipBody() })).status),
    );
    assert.deepEqual(statuses.sort(), [201, 201, 507, 507]);
    await create({ token: 'user-2' });
    // Deleting makes room.
    const [clip] = await list();
    assert.ok(clip);
    await remove(clip.id);
    await create();
  });
});

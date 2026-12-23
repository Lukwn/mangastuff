import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, before, beforeEach, describe, test } from 'node:test';
import { createClipServer } from '../src/server.ts';
import type { ServerOptions } from '../src/server.ts';
import { close, fakeSuwayomi, JPEG, listen, PNG, WEBP } from './helpers.ts';

const ID = '11111111-2222-4333-8444-555555555555';
const suwayomi = fakeSuwayomi();
let suwayomiUrl = '';
let dataDir = '';
let server: Server;
let url = '';

async function start(extra: Partial<ServerOptions> = {}): Promise<void> {
  ({ server } = createClipServer({ suwayomiUrl, dataDir, ...extra }));
  url = await listen(server);
}

const get = (path: string, token = 'user-1') => fetch(url + path, { headers: { Authorization: `Bearer ${token}` } });

function post(body: unknown, headers: Record<string, string> = { Authorization: 'Bearer user-1' }) {
  return fetch(`${url}/api/clips/covers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

const png = PNG.toString('base64');

before(async () => {
  suwayomiUrl = await listen(suwayomi);
});
after(() => close(suwayomi));

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'covers-'));
  await start();
});
afterEach(async () => {
  await close(server);
  await rm(dataDir, { recursive: true, force: true });
});

describe('own covers', () => {
  test('upload and read, also after a restart, without becoming a clipping', async () => {
    for (const [bytes, type] of [
      [PNG, 'image/png'],
      [JPEG, 'image/jpeg'],
      [WEBP, 'image/webp'],
    ] as const) {
      const response = await post({ image: bytes.toString('base64') });
      assert.equal(response.status, 201);
      const { id, imageUrl } = (await response.json()) as { id: string; imageUrl: string };
      assert.equal(imageUrl, `/api/clips/covers/${id}`);
      await close(server);
      await start();
      const image = await get(imageUrl);
      assert.equal(image.status, 200);
      assert.equal(image.headers.get('content-type'), type);
      assert.equal(image.headers.get('cache-control'), 'private, max-age=31536000, immutable');
      assert.equal(image.headers.get('content-security-policy'), "default-src 'none'; sandbox");
      assert.deepEqual(Buffer.from(await image.arrayBuffer()), bytes);
    }
    assert.deepEqual(await (await get('/api/clips')).json(), { clips: [] });
    assert.equal((await readdir(join(dataDir, '1', 'covers'))).length, 3);
  });

  test('users cannot see each other', async () => {
    assert.equal((await post({ image: png, id: ID })).status, 201);
    assert.equal((await get(`/api/clips/covers/${ID}`, 'user-2')).status, 404);
    assert.equal((await post({ image: png, id: ID }, { Authorization: 'Bearer user-2' })).status, 201);
  });

  test('a repeated id writes nothing', async () => {
    await close(server);
    await start({ maxCovers: 1 });
    const first = await post({ image: png, id: ID });
    assert.equal(first.status, 201);
    // Even with the limit reached and another format.
    const again = await post({ image: WEBP.toString('base64'), id: ID });
    assert.equal(again.status, 200);
    assert.deepEqual(await again.json(), await first.json());
    assert.deepEqual(await readdir(join(dataDir, '1', 'covers')), [`${ID}.png`]);
  });

  test('limits the covers of each user, even when posted at once', async () => {
    await close(server);
    await start({ maxCovers: 2 });
    const statuses = await Promise.all(Array.from({ length: 4 }, async () => (await post({ image: png })).status));
    assert.deepEqual(statuses.sort(), [201, 201, 507, 507]);
    assert.equal((await post({ image: png }, { Authorization: 'Bearer user-2' })).status, 201);
  });

  test('rejects large and invalid images', async () => {
    const sized = (length: number) => Buffer.concat([PNG, Buffer.alloc(length - PNG.length)]).toString('base64');
    assert.equal((await post({ image: sized(1024 * 1024 + 1) })).status, 413);
    assert.equal((await post({ image: sized(2 * 1024 * 1024) })).status, 413);
    for (const body of [{}, { image: 'nope' }, { image: Buffer.from('GIF89a').toString('base64') }, [], null]) {
      assert.equal((await post(body)).status, 400, JSON.stringify(body));
    }
    assert.equal((await post({ image: sized(1024 * 1024) })).status, 201);
  });

  test('the cookie can read but not write, and a token is required', async () => {
    await post({ image: png, id: ID });
    const cookie = 'suwayomi-server-token=user-1';
    assert.equal((await fetch(`${url}/api/clips/covers/${ID}`, { headers: { Cookie: cookie } })).status, 200);
    assert.equal((await post({ image: png }, { Cookie: cookie })).status, 401);
    assert.equal((await post({ image: png }, {})).status, 401);
    assert.equal((await fetch(`${url}/api/clips/covers/${ID}`)).status, 401);
    assert.equal((await post({ image: png }, { Authorization: 'Bearer user-1', 'Content-Type': 'text/plain' })).status, 415);
  });

  test('rejects bad ids and methods', async () => {
    for (const id of ['mine', '', 7, '../x', 'AAAAAAAA-2222-4333-8444-555555555555']) {
      assert.equal((await post({ image: png, id })).status, 400, String(id));
    }
    for (const id of ['abc', '..%2f..%2fetc', ID]) {
      assert.equal((await get(`/api/clips/covers/${id}`)).status, 404, id);
    }
    assert.equal((await get('/api/clips/covers')).status, 405);
  });
});

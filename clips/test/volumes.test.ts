import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { Server, ServerResponse } from 'node:http';
import { after, afterEach, before, beforeEach, describe, test } from 'node:test';
import { createClipServer } from '../src/server.ts';
import type { ServerOptions } from '../src/server.ts';
import type { Volume } from '../src/volumes.ts';
import { close, fakeSuwayomi, JPEG, listen, PNG } from './helpers.ts';

const MANGA = 'aaaaaaaa-bbbb-1ccc-8ddd-eeeeeeeeeeee';
const COLORED = 'ffffffff-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const file = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}.jpg`;

const manga = (id: string, al: string | null, tags: string[] = []) => ({
  id,
  attributes: {
    links: al === null ? null : { al },
    tags: tags.map((en) => ({ attributes: { name: { en } } })),
    originalLanguage: 'ko',
  },
});
const cover = (volume: string | null, locale: string, n: number) => ({
  attributes: { volume, locale, fileName: file(n) },
});

// --- Fake MangaDex, API and uploads in one. ---
let search: Record<string, unknown[]> = {};
let covers: unknown[] = [];
let aggregate: unknown = {};
let failing: string | null = null;
let upload: { status: number; body: Buffer } = { status: 200, body: JPEG };
let requests: URL[] = [];
let agents = new Set<string | undefined>();

function json(res: ServerResponse, value: unknown): void {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(value));
}

const mangaDex = createServer((req, res) => {
  const url = new URL(req.url ?? '', 'http://fake');
  requests.push(url);
  agents.add(req.headers['user-agent']);
  if (failing !== null && url.pathname.includes(failing)) return void res.writeHead(500).end();
  if (url.pathname === '/manga') {
    assert.deepEqual(url.searchParams.getAll('contentRating[]'), ['safe', 'suggestive', 'erotica']);
    // Without it, MangaDex puts the latest updates first.
    assert.equal(url.searchParams.get('order[relevance]'), 'desc');
    return json(res, { data: search[url.searchParams.get('title') ?? ''] ?? [] });
  }
  if (url.pathname === '/cover') {
    const offset = Number(url.searchParams.get('offset'));
    const limit = Number(url.searchParams.get('limit'));
    return json(res, { total: covers.length, data: covers.slice(offset, offset + limit) });
  }
  if (url.pathname.endsWith('/aggregate')) return json(res, { volumes: aggregate });
  if (url.pathname.startsWith('/covers/')) return void res.writeHead(upload.status).end(upload.body);
  res.writeHead(404).end();
});

const suwayomi: Server = fakeSuwayomi();
let suwayomiUrl = '';
let mangaDexUrl = '';
let server: Server;
let url = '';
let clock = 0;

async function start(extra: Partial<ServerOptions> = {}): Promise<void> {
  ({ server } = createClipServer({
    suwayomiUrl,
    // Nothing is written by these routes.
    dataDir: 'unused',
    now: () => clock,
    volumes: { apiUrl: mangaDexUrl, uploadsUrl: mangaDexUrl },
    ...extra,
  }));
  url = await listen(server);
}

const get = (path: string, token: string | null = 'user-1') =>
  fetch(url + path, { headers: token === null ? {} : { Authorization: `Bearer ${token}` } });

async function find(titles = ['Title'], anilist = 7): Promise<Volume[]> {
  const query = new URLSearchParams({ anilist: String(anilist) });
  for (const title of titles) query.append('title', title);
  const response = await get(`/api/clips/volumes?${query}`);
  assert.equal(response.status, 200, await response.clone().text());
  return ((await response.json()) as { volumes: Volume[] }).volumes;
}

const chaptersOf = (volumes: Volume[]) => volumes.map(({ chapters }) => chapters);
const volumeWith = (...chapters: string[]) => ({ chapters: Object.fromEntries(chapters.map((c) => [c, {}])) });

before(async () => {
  suwayomiUrl = await listen(suwayomi);
  mangaDexUrl = await listen(mangaDex);
});
after(async () => {
  await close(suwayomi);
  await close(mangaDex);
});

beforeEach(async () => {
  search = { Title: [manga(MANGA, '7')] };
  covers = [cover('1', 'ja', 1)];
  aggregate = { '1': volumeWith('1', '2') };
  failing = null;
  upload = { status: 200, body: JPEG };
  requests = [];
  agents = new Set();
  clock = 1_700_000_000_000;
  await start();
});
afterEach(() => close(server));

describe('volume covers', () => {
  test('matches by AniList id, not by title, trying the titles in order', async () => {
    search = { Title: [manga(COLORED, '8'), manga(COLORED, null)], Other: [manga(MANGA, '7')] };
    assert.deepEqual(await find(['Title', 'Other', 'Never']), [
      { volume: '1', covers: [{ locale: 'ja', imageUrl: `/api/clips/volumes/${MANGA}/${file(1)}` }], chapters: [1, 2] },
    ]);
    const searched = requests.filter((r) => r.pathname === '/manga').map((r) => r.searchParams.get('title'));
    assert.deepEqual(searched, ['Title', 'Other']);
    assert.deepEqual([...agents], ['manga-reader/1.0']);
  });

  test('avoids colored and unofficial editions, unless there is nothing else', async () => {
    search = { Title: [manga(COLORED, '7', ['Official Colored']), manga(MANGA, '7', ['Action'])] };
    assert.match((await find())[0]!.covers[0]!.imageUrl, new RegExp(MANGA));
    search = { Other: [manga(COLORED, '7', ['Fan Colored']), manga(MANGA, '7', ['Doujinshi'])] };
    assert.match((await find(['Other']))[0]!.covers[0]!.imageUrl, new RegExp(COLORED));
  });

  test('pages through the covers, keeping editions and the wanted locales', async () => {
    covers = [
      ...Array.from({ length: 100 }, (_, i) => cover('10', 'fr', i)),
      cover('10', 'en', 101),
      cover(null, 'en', 102),
      cover('extra', 'en', 103),
      cover('2', 'ko', 104),
      cover('2', 'es-la', 105),
      { attributes: { volume: '3', locale: 'en', fileName: '../x.jpg' } },
      null,
    ];
    const volumes = await find();
    assert.deepEqual(volumes.map((v) => [v.volume, v.covers.map((c) => c.locale)]), [
      ['2', ['ko', 'es-la']],
      ['10', ['en']],
    ]);
    assert.equal(requests.filter((r) => r.pathname === '/cover').length, 2);
  });

  test('takes a decimal volume as another edition of the whole one, if there is one', async () => {
    covers = [cover('1', 'ja', 1), cover('1.1', 'en', 2), cover('2.5', 'ja', 3)];
    const volumes = await find();
    assert.deepEqual(
      volumes.map((item) => [item.volume, item.covers.map(({ locale }) => locale)]),
      [
        ['1', ['ja', 'en']],
        ['2.5', ['ja']],
      ],
    );
  });

  test('stops after five pages of covers', async () => {
    covers = Array.from({ length: 700 }, (_, i) => cover('1', 'en', i));
    assert.equal((await find())[0]!.covers.length, 500);
  });

  test('corrects wrong chapter data', async () => {
    covers = ['1', '2', '3', '4', '5'].map((v, i) => cover(v, 'en', i));
    aggregate = {
      '4': volumeWith('20', '21'),
      // Runs into the next one.
      '1': volumeWith('1', '9', '9.5', '10', '30', 'none'),
      '2': volumeWith('10', '19'),
      // Starts before the previous one.
      '3': volumeWith('5', '6'),
      none: volumeWith('99'),
    };
    assert.deepEqual(chaptersOf(await find()), [[1, 9.5], [10, 19], null, [20, 21], null]);
  });

  test('accepts an empty aggregate', async () => {
    aggregate = [];
    assert.deepEqual(chaptersOf(await find()), [null]);
  });

  test('answers without chapters if they fail, and asks again', async () => {
    failing = '/aggregate';
    assert.deepEqual(chaptersOf(await find()), [null]);
    failing = null;
    assert.deepEqual(chaptersOf(await find()), [[1, 2]]);
  });

  test('caches answers, also not found, until the ttl', async () => {
    await Promise.all([find(), find(), find()]);
    assert.equal(requests.length, 3);
    await find();
    assert.equal(requests.length, 3);

    assert.deepEqual(await find(['Missing']), []);
    assert.deepEqual(await find(['Missing']), []);
    assert.equal(requests.length, 4);
    // Other titles may find it.
    assert.equal((await find(['Missing', 'Title'])).length, 1);

    requests = [];
    clock += 24 * 60 * 60 * 1000 + 1;
    await find();
    assert.equal(requests.length, 3);
  });

  test('does not cache failures', async () => {
    for (const path of ['/manga', '/cover']) {
      failing = path;
      assert.equal((await get('/api/clips/volumes?anilist=7&title=Title')).status, 502, path);
    }
    failing = null;
    assert.equal((await find()).length, 1);
  });

  test('rejects invalid queries', async () => {
    const queries = [
      '',
      'anilist=7',
      'title=a',
      'anilist=0&title=a',
      'anilist=1.5&title=a',
      'anilist=99999999999999999999&title=a',
      'anilist=7&title=',
      `anilist=7&title=${'x'.repeat(301)}`,
      `anilist=7${'&title=a'.repeat(6)}`,
    ];
    for (const query of queries) assert.equal((await get(`/api/clips/volumes?${query}`)).status, 400, query);
    assert.equal(requests.length, 0);
  });

  test('requires a user', async () => {
    for (const path of ['/api/clips/volumes?anilist=7&title=Title', `/api/clips/volumes/${MANGA}/${file(1)}`]) {
      assert.equal((await get(path, null)).status, 401, path);
      assert.equal((await get(path, 'wrong')).status, 401, path);
    }
    assert.equal(requests.length, 0);
  });

  test('proxies images in the three sizes, typed by their content', async () => {
    const path = `/api/clips/volumes/${MANGA}/${file(1)}`;
    for (const size of ['', '?size=256', '?size=512']) {
      const response = await get(path + size);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), 'image/jpeg');
      assert.equal(response.headers.get('cache-control'), 'private, max-age=31536000, immutable');
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), JPEG);
    }
    assert.deepEqual(
      requests.map((r) => r.pathname),
      ['', '.256.jpg', '.512.jpg'].map((suffix) => `/covers/${MANGA}/${file(1)}${suffix}`),
    );
    upload = { status: 200, body: PNG };
    assert.equal((await get(path)).headers.get('content-type'), 'image/png');
    for (const size of ['?size=100', '?size=', '?size=256.jpg']) {
      assert.equal((await get(path + size)).status, 400, size);
    }
  });

  test('rejects paths that are not a cover, and bad upstream answers', async () => {
    const bad = [
      `${MANGA}/..%2f..%2fsecret.jpg`,
      `${MANGA}/${file(1)}.256.jpg`,
      `${MANGA}/${file(1).replace('.jpg', '.svg')}`,
      `..%2f${MANGA}/${file(1)}`,
      `abc/${file(1)}`,
    ];
    for (const path of bad) assert.equal((await get(`/api/clips/volumes/${path}`)).status, 404, path);
    assert.equal(requests.length, 0);

    const path = `/api/clips/volumes/${MANGA}/${file(1)}`;
    const answers: [number, Buffer, number][] = [
      [404, JPEG, 404],
      [500, JPEG, 502],
      [200, Buffer.from('<html>'), 502],
      [200, Buffer.concat([JPEG, Buffer.alloc(10 * 1024 * 1024)]), 502],
    ];
    for (const [status, body, expected] of answers) {
      upload = { status, body };
      assert.equal((await get(path)).status, expected, `${status} ${body.length}`);
    }
  });
});

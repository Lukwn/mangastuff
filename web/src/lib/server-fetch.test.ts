import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConnectionError, serverFetch } from './server-fetch';

const fetchMock = vi.fn<typeof fetch>();

describe('serverFetch', () => {
  afterEach(() => vi.unstubAllGlobals());

  const failWith = (error: unknown) => {
    fetchMock.mockReset();
    fetchMock.mockRejectedValue(error);
    vi.stubGlobal('fetch', fetchMock);
  };

  it('passes the answer through', async () => {
    const response = new Response('{}', { status: 502 });
    fetchMock.mockResolvedValue(response);
    vi.stubGlobal('fetch', fetchMock);
    await expect(serverFetch('/api/x')).resolves.toBe(response);
  });

  it('says in plain words that there is no connection', async () => {
    const cause = new TypeError('Failed to fetch');
    failWith(cause);
    const error = await serverFetch('/api/x').catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(ConnectionError);
    expect(error).toMatchObject({ name: 'ConnectionError', message: 'No hay conexión con el servidor.', cause });
  });

  it('names the server it could not reach', async () => {
    failWith(new TypeError('NetworkError when attempting to fetch resource.'));
    await expect(serverFetch('https://example.test', {}, 'AniList')).rejects.toThrow('No hay conexión con AniList.');
  });

  it('leaves aborts alone', async () => {
    const abort = new DOMException('Aborted', 'AbortError');
    failWith(abort);
    await expect(serverFetch('/api/x')).rejects.toBe(abort);

    const controller = new AbortController();
    const reason = new TypeError('left the page');
    controller.abort(reason);
    failWith(reason);
    await expect(serverFetch('/api/x', { signal: controller.signal })).rejects.toBe(reason);
  });
});

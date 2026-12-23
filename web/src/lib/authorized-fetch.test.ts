import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from './auth';
import { authorizedFetch } from './authorized-fetch';

const fetchMock = vi.fn<typeof fetch>();
const authorization = (call: number) => new Headers(fetchMock.mock.calls[call]?.[1]?.headers).get('Authorization');

describe('authorizedFetch', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    useAuthStore.setState({ accessToken: null, refreshToken: null, authRequired: false });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sends no header without a session', async () => {
    fetchMock.mockResolvedValue(new Response('{}'));
    await authorizedFetch('/api/clips');
    expect(authorization(0)).toBeNull();
  });

  it('refreshes once on 401 and retries with the new token', async () => {
    useAuthStore.setState({ accessToken: 'old', refreshToken: 'refresh' });
    fetchMock
      .mockResolvedValueOnce(new Response('', { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { refreshToken: { accessToken: 'new' } } })))
      .mockResolvedValueOnce(new Response('{}'));
    const response = await authorizedFetch('/api/clips');
    expect(response.status).toBe(200);
    expect([authorization(0), authorization(2)]).toEqual(['Bearer old', 'Bearer new']);
    expect(useAuthStore.getState().authRequired).toBe(false);
  });

  it('asks to sign in when the 401 persists', async () => {
    useAuthStore.setState({ accessToken: 'old', refreshToken: null });
    fetchMock.mockResolvedValue(new Response('', { status: 401 }));
    await authorizedFetch('/api/clips');
    expect(useAuthStore.getState().authRequired).toBe(true);
  });
});

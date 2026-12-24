import { refreshAccessToken, useAuthStore } from './auth';
import { isSessionStale, renewedToken } from './graphql-client';
import { serverFetch } from './server-fetch';

/**
 * `fetch` for services next to Suwayomi that accept its access token: the same handling as
 * `execute` (renew a stale token first, refresh once on 401, ask to sign in if that fails).
 * Without a session no header is sent.
 */
export async function authorizedFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const send = (token: string | null) => {
    const headers = new Headers(init.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return serverFetch(input, { ...init, headers });
  };

  const signal = init.signal ?? undefined;
  let response = await send(isSessionStale() ? await renewedToken(signal) : useAuthStore.getState().accessToken);
  if (response.status !== 401) return response;

  if (useAuthStore.getState().refreshToken) {
    const fresh = await refreshAccessToken();
    if (fresh) response = await send(fresh);
  }
  if (response.status === 401) useAuthStore.getState().setAuthRequired(true);
  return response;
}

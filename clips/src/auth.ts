import { createHash } from 'node:crypto';
import { HttpError } from './errors.ts';
import { isObject } from './validate.ts';

// Suwayomi owns the accounts: who a request is from is whatever it answers. The token is
// never decoded here, because its signature cannot be verified.
const CURRENT_USER_QUERY = 'query CurrentUser { user { id username } }';

const MAX_TOKEN_LENGTH = 8192;

export interface AuthOptions {
  suwayomiUrl: string;
  ttlMs?: number;
  maxEntries?: number;
  timeoutMs?: number;
  now?: () => number;
}

/** Resolves a token (or its absence) to the id of the Suwayomi user. */
export type Authenticate = (token: string | null) => Promise<number>;

function isUnauthorized(errors: unknown[]): boolean {
  return errors.some((error) => {
    const message = isObject(error) && typeof error.message === 'string' ? error.message : '';
    const firstLine = message.split(/\r?\n/, 1)[0] ?? '';
    return /\bUnauthorizedException\b/i.test(message) || /\bUnauthorized\b/i.test(firstLine);
  });
}

export function createAuthenticator(options: AuthOptions): Authenticate {
  const { suwayomiUrl, ttlMs = 60_000, maxEntries = 500, timeoutMs = 5000, now = Date.now } = options;
  const endpoint = `${suwayomiUrl.replace(/\/+$/, '')}/api/graphql`;
  // Keyed by the hash of the token, so that tokens are not kept around.
  const cache = new Map<string, { userId: number; expiresAt: number }>();
  const inFlight = new Map<string, Promise<number>>();

  async function lookUp(token: string | null): Promise<number> {
    let status: number;
    let body: unknown;
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token === null ? {} : { Authorization: `Bearer ${token}` }),
        },
        body: JSON.stringify({ query: CURRENT_USER_QUERY }),
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
      status = response.status;
      if (status === 401) {
        await response.body?.cancel();
        throw new HttpError(401, 'Unauthorized');
      }
      body = await response.json();
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(502, 'Suwayomi is unreachable');
    }

    if (isObject(body)) {
      if (Array.isArray(body.errors) && body.errors.length > 0) {
        if (isUnauthorized(body.errors)) throw new HttpError(401, 'Unauthorized');
      } else if (status === 200 && isObject(body.data) && isObject(body.data.user)) {
        const id = body.data.user.id;
        if (typeof id === 'number' && Number.isSafeInteger(id) && id >= 0) return id;
      }
    }
    throw new HttpError(502, 'Unexpected answer from Suwayomi');
  }

  return async (token) => {
    // Nothing else can be sent in a header (and no real token looks like that).
    if (token !== null && (token.length > MAX_TOKEN_LENGTH || !/^[\x21-\x7e]+$/.test(token))) {
      throw new HttpError(401, 'Unauthorized');
    }
    const key = token === null ? '' : createHash('sha256').update(token).digest('hex');

    const cached = cache.get(key);
    if (cached && cached.expiresAt > now()) return cached.userId;

    // A wall of images arrives at once: they all wait for the same lookup.
    let pending = inFlight.get(key);
    if (!pending) {
      pending = lookUp(token)
        .then((userId) => {
          cache.delete(key);
          cache.set(key, { userId, expiresAt: now() + ttlMs });
          // Maps iterate in insertion order: the first key is the oldest.
          for (const oldest of cache.keys()) {
            if (cache.size <= maxEntries) break;
            cache.delete(oldest);
          }
          return userId;
        })
        .finally(() => inFlight.delete(key));
      inFlight.set(key, pending);
    }
    return pending;
  };
}

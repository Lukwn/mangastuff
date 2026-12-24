import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TypedDocumentString } from '../graphql/generated/graphql';
import { useAuthStore } from './auth';
import { execute, GraphQLRequestError, HttpError } from './graphql-client';

describe('GraphQLRequestError', () => {
  it('explains a missing permission', () => {
    const error = new GraphQLRequestError([
      { message: 'Exception while fetching data (/users) : Forbidden\r\n\r\nForbiddenException: Forbidden' },
    ]);
    expect(error.message).toBe('Tu cuenta no tiene permiso para hacer esto.');
  });

  it('keeps the first line of any other error', () => {
    const error = new GraphQLRequestError([{ message: 'Exception while fetching data (/x) : Boom\n\tat y' }]);
    expect(error.message).toBe('Boom');
  });

  it('says that something is no longer there', () => {
    const error = new GraphQLRequestError([
      {
        message:
          "The field at path '/manga' was declared as a non null type, but the code involved in retrieving data has wrongly returned a null value.",
      },
    ]);
    expect(error.message).toBe('Ya no está en el servidor.');
  });

  it('says that the source refuses', () => {
    for (const message of [
      'HTTP error 403',
      'Exception while fetching data (/fetchSourceManga) : HTTP error 403',
      'Exception while fetching data (/x) : java.io.IOException: eu.kanade.tachiyomi.network.HttpException: HTTP error 403\n\tat y',
    ]) {
      expect(new GraphQLRequestError([{ message }]).message).toBe('La fuente responde con un error (403).');
    }
  });
});

/** A JWT that expires `seconds` from now; only its payload is read. */
function token(seconds: number): string {
  return `x.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + seconds }))}.x`;
}

const query = { toString: () => 'query Ping { ping }' } as unknown as TypedDocumentString<
  { ping: boolean },
  Record<string, never>
>;

describe('HttpError', () => {
  it('is a sentence for each kind of status', () => {
    expect([401, 403, 404, 502, 418].map((status) => new HttpError(status).message)).toEqual([
      'El servidor no permite el acceso. Vuelve a iniciar sesión.',
      'El servidor no permite el acceso. Vuelve a iniciar sesión.',
      'No se ha encontrado en el servidor.',
      'El servidor ha fallado. Vuelve a probar en unos minutos.',
      'El servidor ha rechazado la petición.',
    ]);
  });
});

describe('execute with an expired access token', () => {
  const stale = token(-60);
  const fresh = token(3600);
  let refresh: () => Response;
  /** The Authorization of every request that is not the refresh. */
  let sent: (string | undefined)[];
  let refreshes: number;

  beforeEach(() => {
    sent = [];
    refreshes = 0;
    useAuthStore.setState({ accessToken: stale, refreshToken: 'refresh', authRequired: false });
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      if (String(init.body).includes('refreshToken')) {
        refreshes++;
        return refresh();
      }
      sent.push((init.headers as Record<string, string>).Authorization);
      return Response.json({ data: { ping: true } });
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    useAuthStore.setState({ accessToken: null, refreshToken: null, authRequired: false });
  });

  it('refreshes it once for parallel operations and only sends the new one', async () => {
    refresh = () => Response.json({ data: { refreshToken: { accessToken: fresh } } });
    await Promise.all([execute(query), execute(query)]);
    expect(refreshes).toBe(1);
    expect(sent).toEqual([`Bearer ${fresh}`, `Bearer ${fresh}`]);
  });

  it('sends nothing when the refresh is rejected', async () => {
    refresh = () => new Response(null, { status: 401 });
    await expect(execute(query)).rejects.toEqual(new HttpError(401));
    expect(sent).toEqual([]);
    expect(useAuthStore.getState().authRequired).toBe(true);
  });

  it('carries on with the old one when the network fails', async () => {
    refresh = () => {
      throw new TypeError('offline');
    };
    await expect(execute(query)).resolves.toEqual({ ping: true });
    expect(sent).toEqual([`Bearer ${stale}`]);
    expect(useAuthStore.getState().refreshToken).toBe('refresh');
  });
});

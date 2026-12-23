import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SetMangaMetasDocument } from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { queryKeys } from '../../lib/query-keys';
import { uploadCover } from './covers-api';
import { setCover, useCoverNotice } from './use-set-cover';

vi.mock('../../lib/graphql-client', () => ({ execute: vi.fn() }));
vi.mock('./covers-api', () => ({ uploadCover: vi.fn(), MAX_COVER_BYTES: 1024 }));
vi.mock('../reader/clipping/cut-image', () => ({ encodeImage: vi.fn(async () => ({ image: 'AAAA' })) }));

const OLD = '11111111-1111-4111-8111-111111111111';
const NEW = '22222222-2222-4222-8222-222222222222';
const calls: string[] = [];
const metaOf = (value: string) => [{ key: 'lector.cover', value }];
const written = () =>
  vi
    .mocked(execute)
    .mock.calls.filter(([document]) => (document as unknown) === SetMangaMetasDocument)
    .map(([, variables]) => variables);

function cachedClient() {
  const client = new QueryClient();
  client.setQueryData(queryKeys.manga(7), { id: 7, meta: metaOf(OLD) });
  client.setQueryData(queryKeys.libraryMangas, [
    { id: 7, meta: metaOf(OLD) },
    { id: 8, meta: [] },
  ]);
  client.setQueryData(queryKeys.readingHistory, []);
  return client;
}

describe('setCover', () => {
  beforeEach(() => {
    calls.length = 0;
    useCoverNotice.getState().dismiss();
    vi.mocked(execute).mockReset();
    vi.mocked(execute).mockImplementation(async () => {
      calls.push('meta');
      return {} as never;
    });
    vi.mocked(uploadCover).mockImplementation(async () => {
      calls.push('upload');
      return { id: NEW, imageUrl: `/api/clips/covers/${NEW}` };
    });
    vi.stubGlobal(
      'Image',
      class {
        src = '';
        async decode() {
          calls.push(`decode ${this.src}`);
        }
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('uploads, then points the manga at it and patches what is cached', async () => {
    const client = cachedClient();
    await setCover(client, 7, { draw: async () => document.createElement('canvas'), previous: OLD });

    expect(calls).toEqual(['upload', `decode /api/clips/covers/${NEW}`, 'meta']);
    expect(written()).toEqual([{ items: [{ mangaIds: [7], metas: metaOf(NEW) }] }]);
    expect(client.getQueryData(queryKeys.manga(7))).toEqual({ id: 7, meta: metaOf(NEW) });
    expect(client.getQueryData(queryKeys.libraryMangas)).toEqual([
      { id: 7, meta: metaOf(NEW) },
      { id: 8, meta: [] },
    ]);
    expect(client.getQueryState(queryKeys.readingHistory)?.isInvalidated).toBe(true);
  });

  it('goes back to the original without uploading, and undoes to what there was', async () => {
    const client = cachedClient();
    await setCover(client, 7, { draw: null, previous: OLD });
    expect(calls).toEqual(['meta']);
    expect(client.getQueryData(queryKeys.manga(7))).toEqual({ id: 7, meta: metaOf('') });

    useCoverNotice.getState().revert();
    await vi.waitFor(() => expect(client.getQueryData(queryKeys.manga(7))).toEqual({ id: 7, meta: metaOf(OLD) }));
    expect(written().at(-1)).toEqual({ items: [{ mangaIds: [7], metas: metaOf(OLD) }] });
    expect(useCoverNotice.getState().undo).toBeNull();
  });

  it('says when the undo fails', async () => {
    await setCover(cachedClient(), 7, { draw: null, previous: OLD });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.mocked(execute).mockRejectedValue(new Error('offline'));
    useCoverNotice.getState().revert();
    await vi.waitFor(() => expect(useCoverNotice.getState().failed).toBe(true));
    useCoverNotice.getState().dismiss();
  });
});

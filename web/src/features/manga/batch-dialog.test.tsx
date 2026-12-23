import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SetMangaMetasDocument,
  SetUserUpdateSettingsDocument,
  UserUpdateSettingsDocument,
} from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { BatchDialog } from './batch-dialog';

vi.mock('../../lib/graphql-client', () => ({ execute: vi.fn() }));

const calls: unknown[] = [];
let excluded = true;
let failing = false;

function save(option: string) {
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BatchDialog mangaId={7} current={0} onClose={onClose} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('radio', { name: option }));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  return onClose;
}

const writes = () => calls.filter((document) => document !== UserUpdateSettingsDocument);

describe('BatchDialog', () => {
  beforeEach(() => {
    calls.length = 0;
    excluded = true;
    failing = false;
    vi.mocked(execute).mockImplementation(async (document) => {
      const called = document as unknown;
      calls.push(called);
      const userSettings = { excludeUnreadChapters: excluded, excludeNotStarted: false };
      if (called === UserUpdateSettingsDocument) return { userSettings } as never;
      if (called === SetUserUpdateSettingsDocument) {
        if (failing) throw new Error('nope');
        return { setUserSettings: { userSettings } } as never;
      }
      return {} as never;
    });
  });
  afterEach(cleanup);

  it('lets the server look for chapters before writing the meta', async () => {
    const onClose = save('5');
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(writes()).toEqual([SetUserUpdateSettingsDocument, SetMangaMetasDocument]);
  });

  it('skips the setting if it is already off, and when choosing none', async () => {
    excluded = false;
    const onClose = save('5');
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(writes()).toEqual([SetMangaMetasDocument]);
    cleanup();
    calls.length = 0;
    excluded = true;
    const closed = save('No juntar');
    await waitFor(() => expect(closed).toHaveBeenCalled());
    expect(writes()).toEqual([SetMangaMetasDocument]);
  });

  it('writes nothing if the setting fails', async () => {
    failing = true;
    const onClose = save('5');
    await screen.findByText(/nope/);
    expect(writes()).toEqual([SetUserUpdateSettingsDocument]);
    expect(onClose).not.toHaveBeenCalled();
  });
});

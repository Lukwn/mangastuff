import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../lib/auth';
import { AuthGate } from './auth-gate';

const token = (sub: string) => `x.${btoa(JSON.stringify({ sub, exp: Date.now() / 1000 + 3600 }))}.x`;

function Page({ load }: { load: (options: { signal: AbortSignal }) => Promise<string> }) {
  const query = useQuery({ queryKey: ['page'], queryFn: load });
  return <p>{query.data ?? 'loading'}</p>;
}

describe('AuthGate', () => {
  beforeEach(() => {
    useAuthStore.setState({ accessToken: null, refreshToken: null, authRequired: true, userId: null });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    useAuthStore.setState({ accessToken: null, refreshToken: null, authRequired: false, userId: null });
  });

  it('loads the page after signing in, without what the last account left', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ data: { login: { accessToken: token('2'), refreshToken: 'refresh' } } })),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    client.setQueryData(['page'], 'of the other account');
    // As `fetch` does: a cancelled request never answers.
    const load = ({ signal }: { signal: AbortSignal }) =>
      new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => resolve('of this account'), 20);
        signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new Error('aborted'));
        });
      });
    render(
      <QueryClientProvider client={client}>
        <AuthGate>
          <Page load={load} />
        </AuthGate>
      </QueryClientProvider>,
    );

    fireEvent.change(screen.getByLabelText('Usuario'), { target: { value: 'someone' } });
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'secret' } });
    fireEvent.submit(screen.getByLabelText('Usuario').closest('form')!);

    expect(await screen.findByText('of this account')).toBeTruthy();
    expect(screen.queryByText('of the other account')).toBeNull();
  });
});

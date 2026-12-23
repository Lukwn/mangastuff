import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { fetchCast } from '../home/anilist-client';
import { CastDialog } from './cast-dialog';

vi.mock('../home/anilist-client', async (original) => ({
  ...(await original<typeof import('../home/anilist-client')>()),
  fetchCast: vi.fn(),
}));

const manga = { id: 7, title: 'The series', meta: [{ key: 'lector.anilistId', value: '31668' }] };

function renderDialog() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CastDialog manga={manga} onClose={vi.fn()} />
    </QueryClientProvider>,
  );
}

describe('CastDialog', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal ??= function () {
      this.open = true;
    };
  });
  afterEach(cleanup);

  it('separates the main characters from the rest', async () => {
    vi.mocked(fetchCast).mockResolvedValue([
      { id: 1, role: 'MAIN', name: 'Ken', native: '研', image: null },
      { id: 2, role: 'BACKGROUND', name: 'Extra', native: null, image: '/extra.jpg' },
    ]);
    renderDialog();
    expect(await screen.findByRole('heading', { name: 'Protagonistas' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Secundarios' })).toBeTruthy();
    expect(screen.getByText('研')).toBeTruthy();
  });

  it('says when there is none', async () => {
    vi.mocked(fetchCast).mockResolvedValue([]);
    renderDialog();
    expect(await screen.findByText('AniList no tiene el reparto de este manga.')).toBeTruthy();
  });

  it('offers to try again after a failure', async () => {
    vi.mocked(fetchCast).mockRejectedValueOnce(new Error('boom')).mockResolvedValue([]);
    renderDialog();
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('AniList no tiene el reparto de este manga.')).toBeTruthy();
  });
});

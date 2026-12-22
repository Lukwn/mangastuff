import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BestMatches } from './best-matches';
import type { SourceManga } from './browse-queries';
import type { MangaMatch } from './search-matches';

const match = {
  key: 'real',
  title: 'Real',
  sourceCount: 1,
  entries: [{ manga: { id: 1, title: 'Real', inLibrary: false } as SourceManga, source: { id: 'a', name: 'Uno' } }],
} as unknown as MangaMatch;

const view = (pending: number, matches = [match]) => (
  <MemoryRouter>
    <BestMatches matches={matches} pending={pending} total={3} />
  </MemoryRouter>
);
const cards = () => screen.queryAllByTestId('browse-card').length;
const status = () => screen.getByRole('status').textContent;
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

describe('BestMatches', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('holds the cards back for a while, then shows what there is', () => {
    render(view(2));
    wait(2499);
    expect(cards()).toBe(0);
    expect(status()).toBe('Buscando… 1 de 3 fuentes');
    wait(1);
    expect(cards()).toBe(1);
    expect(status()).toBe('Buscando… 1 de 3 fuentes');
  });

  it('keeps the skeleton while there are no matches', () => {
    const { container } = render(view(1, []));
    wait(2500);
    expect(cards()).toBe(0);
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it('shows the cards at once when every source has answered', () => {
    render(view(0));
    expect(cards()).toBe(1);
    expect(status()).toBe('3 fuentes consultadas');
  });
});

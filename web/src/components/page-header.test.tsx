import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { PageArtContext } from './page-art';
import { PageHeader } from './page-header';

afterEach(cleanup);

function renderHeader(cover: string | null) {
  return render(
    <MemoryRouter>
      <PageArtContext value={{ cover, pending: false, onCoverError: () => {}, setOverArt: () => {} }}>
        <PageHeader title="Explorar" back={{ to: '/browse', label: 'Volver' }} />
      </PageArtContext>
    </MemoryRouter>,
  );
}

describe('PageHeader', () => {
  it('has no art without a cover', () => {
    const { container } = renderHeader(null);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getAllByRole('link', { name: 'Volver' })).toHaveLength(1);
  });

  it('cuts the title out of a strip of the cover', () => {
    const { container } = renderHeader('/cover');
    expect(container.querySelectorAll('img[src="/cover"]')).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Explorar');
    // One way back on phones and another over the art: CSS shows only one of them.
    const links = screen.getAllByRole('link', { name: 'Volver' });
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/browse', '/browse']);
    expect(links[0]!.parentElement!.className).toContain('sm:hidden');
    expect(links[1]!.className).toContain('max-sm:hidden');
  });
});

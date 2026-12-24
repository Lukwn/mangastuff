import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ArtPage } from './art-page';
import { PageArtContext } from './page-art';

afterEach(cleanup);

describe('ArtPage', () => {
  it('shows its title and actions, with art only if there is a cover', () => {
    const page = (cover: string | null) => (
      <PageArtContext value={{ cover, pending: false, onCoverError: () => {}, setOverArt: () => {} }}>
        <ArtPage title="Aquí no hay nada" detail="Nada.">
          <button type="button">Volver</button>
        </ArtPage>
      </PageArtContext>
    );
    const { container, rerender } = render(page(null));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Aquí no hay nada');
    expect(screen.getByRole('button', { name: 'Volver' })).toBeTruthy();
    expect(container.querySelector('img')).toBeNull();

    rerender(page('/cover'));
    expect(container.querySelector('img[src="/cover"]')).toBeTruthy();
  });
});

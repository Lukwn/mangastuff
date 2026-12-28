import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadClip } from './clip-download';
import { ClipViewer } from './clip-viewer';
import type { Clip } from './clips-api';

vi.mock('./clip-download', () => ({ downloadClip: vi.fn() }));

const clip = { id: 'a', mangaTitle: 'Vagabond', chapterName: 'Cap. 1', page: 2, imageUrl: '/a' } as Clip;
const clips = [clip, { ...clip, id: 'b', imageUrl: '/b' }];

function renderViewer() {
  const client = new QueryClient();
  const view = (id: string) => (
    <QueryClientProvider client={client}>
      <ClipViewer clips={clips} id={id} onShow={() => {}} onClose={() => {}} onRead={() => {}} onRemove={() => {}} />
    </QueryClientProvider>
  );
  const { rerender } = render(view('a'));
  return (id: string) => rerender(view(id));
}

describe('ClipViewer download', () => {
  beforeEach(() => {
    vi.mocked(downloadClip).mockReset();
  });
  afterEach(cleanup);

  it('asks once while it is on its way, and says so only for that clipping', async () => {
    vi.mocked(downloadClip).mockReturnValue(new Promise(() => {}));
    const show = renderViewer();

    fireEvent.click(screen.getByRole('button', { name: 'Descargar' }));
    const busy = await screen.findByRole('button', { name: 'Descargando…' });
    expect(busy.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(busy);
    expect(downloadClip).toHaveBeenCalledTimes(1);

    show('b');
    expect(screen.getByRole('button', { name: 'Descargar' })).toBeTruthy();
  });

  it('shows why it failed, only for that clipping', async () => {
    vi.mocked(downloadClip).mockRejectedValue(new Error('Ya no existe.'));
    const show = renderViewer();

    fireEvent.click(screen.getByRole('button', { name: 'Descargar' }));
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo descargar el recorte: Ya no existe.');

    show('b');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

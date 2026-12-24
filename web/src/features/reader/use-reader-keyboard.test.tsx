import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useReaderKeyboard } from './use-reader-keyboard';

const handlers = {
  left: vi.fn(),
  right: vi.fn(),
  next: vi.fn(),
  previous: vi.fn(),
  first: vi.fn(),
  last: vi.fn(),
  toggleFullscreen: vi.fn(),
  cycleMode: vi.fn(),
  cut: vi.fn(),
  cast: vi.fn(),
  escape: vi.fn(),
};

function Reader({ dialog }: { dialog: boolean }) {
  useReaderKeyboard(handlers);
  return <dialog open={dialog} />;
}

describe('useReaderKeyboard', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('opens the cast with P', () => {
    render(<Reader dialog={false} />);
    fireEvent.keyDown(window, { key: 'P' });
    expect(handlers.cast).toHaveBeenCalledOnce();
  });

  it('says when a key is being held', () => {
    render(<Reader dialog={false} />);
    fireEvent.keyDown(window, { key: ' ' });
    fireEvent.keyDown(window, { key: ' ', repeat: true });
    expect(handlers.next.mock.calls).toEqual([[false], [true]]);
  });

  it('does nothing while a dialog is open', () => {
    render(<Reader dialog />);
    for (const key of ['Escape', 'ArrowRight', ' ', 'p']) fireEvent.keyDown(window, { key });
    for (const handler of Object.values(handlers)) expect(handler).not.toHaveBeenCalled();
    // The dialog must still get Esc to close itself.
    expect(fireEvent.keyDown(window, { key: 'Escape' })).toBe(true);
  });
});

import { useEffect, useRef } from 'react';

interface ReaderKeyboardHandlers {
  /** Physical sides: the session maps them to reading order per direction. */
  left: (held: boolean) => void;
  right: (held: boolean) => void;
  /** Reading order, regardless of direction. */
  next: (held: boolean) => void;
  previous: (held: boolean) => void;
  first: () => void;
  last: () => void;
  toggleFullscreen: () => void;
  cycleMode: () => void;
  cut: () => void;
  cast: () => void;
  escape: () => void;
}

/**
 * Reader shortcuts: ← / A and → / D = left / right, Space / PageDown = next,
 * Shift+Space / PageUp = previous, Home / End = first / last page, F = fullscreen,
 * M = next reading mode, R = cut a clipping, P = cast, Esc = close panel / leave. ↑/↓ keep the
 * browser's fine-grained scroll. While a dialog is open, the keys are its own.
 */
export function useReaderKeyboard(handlers: ReaderKeyboardHandlers) {
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (document.querySelector('dialog[open]')) return;
      // Esc works even from a focused slider or select (e.g. inside the settings panel).
      if (event.key === 'Escape') {
        handlersRef.current.escape();
        event.preventDefault();
        return;
      }
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      // Space on a focused button should still press it.
      if (event.key === ' ' && target?.closest('button')) return;

      const handlers = handlersRef.current;
      switch (event.key) {
        case 'ArrowRight':
        case 'd':
        case 'D':
          handlers.right(event.repeat);
          break;
        case 'ArrowLeft':
        case 'a':
        case 'A':
          handlers.left(event.repeat);
          break;
        case 'PageDown':
          handlers.next(event.repeat);
          break;
        case 'PageUp':
          handlers.previous(event.repeat);
          break;
        case ' ':
          if (event.shiftKey) handlers.previous(event.repeat);
          else handlers.next(event.repeat);
          break;
        case 'Home':
          handlers.first();
          break;
        case 'End':
          handlers.last();
          break;
        case 'f':
        case 'F':
          handlers.toggleFullscreen();
          break;
        case 'm':
        case 'M':
          handlers.cycleMode();
          break;
        case 'r':
        case 'R':
          handlers.cut();
          break;
        case 'p':
        case 'P':
          handlers.cast();
          break;
        default:
          return;
      }
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}

import { useEffect, useRef } from 'react';

interface ReaderKeyboardHandlers {
  next: () => void;
  previous: () => void;
  first: () => void;
  last: () => void;
  toggleFullscreen: () => void;
}

/**
 * Reader shortcuts: → / D / Space / PageDown = next, ← / A / Shift+Space / PageUp =
 * previous, Home / End = first / last page, F = fullscreen. ↑/↓ keep the browser's
 * fine-grained scroll.
 */
export function useReaderKeyboard(handlers: ReaderKeyboardHandlers) {
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      // Space on a focused button should still press it.
      if (event.key === ' ' && target?.closest('button')) return;

      const { next, previous, first, last, toggleFullscreen } = handlersRef.current;
      switch (event.key) {
        case 'ArrowRight':
        case 'd':
        case 'D':
        case 'PageDown':
          next();
          break;
        case 'ArrowLeft':
        case 'a':
        case 'A':
        case 'PageUp':
          previous();
          break;
        case ' ':
          if (event.shiftKey) previous();
          else next();
          break;
        case 'Home':
          first();
          break;
        case 'End':
          last();
          break;
        case 'f':
        case 'F':
          toggleFullscreen();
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

import { useEffect } from 'react';

/** Letters typed anywhere, when they are not for a field or an open dialog. */
export function useTypeToSearch(onLetter: (letter: string) => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.repeat) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if ([...event.key].length !== 1 || !/[\p{L}\p{N}]/u.test(event.key)) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable]')) return;
      if (document.querySelector('dialog[open]')) return;
      // It goes in as the initial text: the field does not exist yet.
      event.preventDefault();
      onLetter(event.key);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onLetter]);
}

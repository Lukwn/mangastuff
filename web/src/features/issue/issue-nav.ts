import { useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router';

/** Back to the issue page: a step back when it is the page below, so that history does not grow. */
export function useBackToIssue(over: boolean) {
  const navigate = useNavigate();
  return useCallback(() => {
    void (over ? navigate(-1) : navigate('/numero', { replace: true }));
  }, [navigate, over]);
}

export function useEscape(onEscape: () => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // An open dialog takes its own Escape.
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) onEscape();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onEscape]);
}

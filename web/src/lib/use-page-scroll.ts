import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router';

/** Where each visit was left, by its place in the history. */
const positions = new Map<string, number>();

/** Outside the app layout nothing looks after the scroll: a new page starts at its top, one gone back to, where it was. */
export function usePageScroll() {
  const { key } = useLocation();
  useLayoutEffect(() => {
    const top = positions.get(key) ?? 0;
    // Once what measures itself has its height.
    const frame = requestAnimationFrame(() => {
      window.scrollTo(0, top);
    });
    window.scrollTo(0, top);
    return () => {
      cancelAnimationFrame(frame);
      positions.set(key, window.scrollY);
    };
  }, [key]);
}

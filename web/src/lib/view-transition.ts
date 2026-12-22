import type { MouseEvent } from 'react';

export const COVER_TRANSITION = 'manga-cover';

/**
 * For links that open a manga: its cover, and only its cover, takes part in the view
 * transition. Naming every cover in a grid would make the browser animate all of them.
 */
export function markCover(event: MouseEvent<HTMLElement>) {
  const cover = event.currentTarget.querySelector<HTMLElement>('[data-cover]');
  if (!cover) return;
  for (const other of document.querySelectorAll<HTMLElement>('[data-cover]')) other.style.viewTransitionName = '';
  cover.style.viewTransitionName = COVER_TRANSITION;
}

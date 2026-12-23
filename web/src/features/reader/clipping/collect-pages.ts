import { type SourcePage, containedRect, visibleSurface } from './stage-layout';

export interface ReaderPageOnScreen extends SourcePage {
  index: number;
  image: HTMLImageElement;
}

/** The loaded pages the reading view shows right now. */
export function collectPages(): ReaderPageOnScreen[] {
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  const pages: ReaderPageOnScreen[] = [];
  for (const element of document.querySelectorAll('[data-page-index]')) {
    // Paged modes mark the picture itself; the cascade, the box around it.
    const cascade = !(element instanceof HTMLImageElement);
    const image = cascade ? element.querySelector('img') : element;
    if (!image?.complete || !image.naturalWidth) continue;
    const natural = { width: image.naturalWidth, height: image.naturalHeight };
    const style = getComputedStyle(image);
    const box = image.getBoundingClientRect();
    const rect = style.objectFit === 'contain' ? containedRect(box, natural, style.objectPosition) : box;
    if (visibleSurface(rect, viewport) <= 0) continue;
    const { left, top, width, height } = rect;
    pages.push({
      index: Number((element as HTMLElement).dataset.pageIndex),
      image,
      natural,
      cascade,
      rect: { left, top, width, height },
    });
  }
  return pages.sort((a, b) => a.index - b.index);
}

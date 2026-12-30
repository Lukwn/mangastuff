import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CascadeWidthMode } from '../reader-settings';
import type { ReaderViewHandle } from '../reader-view';
import { CascadeReader } from './cascade-reader';

/** Reports a page's real size, as the preloader does once it is decoded. */
const preloader = vi.hoisted(() => ({ measure: (_url: string, _size: { width: number; height: number }) => {} }));

vi.mock('../use-preloaded-images', () => ({
  usePreloadedImages: (_urls: unknown, _concurrency: unknown, onSize: typeof preloader.measure) => {
    preloader.measure = onSize;
    return { status: new Map(), retry: vi.fn() };
  },
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('CascadeReader', () => {
  it('keeps its place when the column changes width, not when only the height does', () => {
    let width = 500;
    let scrollY = 0;
    let resized = () => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    vi.stubGlobal('scrollTo', vi.fn());
    vi.stubGlobal('innerHeight', 1000);
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
      callback();
      return 0;
    });
    const scrollBy = vi.fn((_x: number, y: number) => (scrollY += y));
    vi.stubGlobal('scrollBy', scrollBy);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
    // Pages twice as tall as wide, one after the other; the footer after them.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const index = Number((this as HTMLElement).dataset.pageIndex ?? 4);
      return { top: index * width * 2 - scrollY, height: width * 2 } as DOMRect;
    });

    render(
      <CascadeReader
        pages={['/1', '/2', '/3', '/4']}
        widthMode="fit-width"
        vertical={false}
        initialPage={0}
        extraPreloadUrls={[]}
        onPageChange={() => {}}
        onToggleChrome={() => {}}
        onPastEnd={() => {}}
        footer={null}
      />,
    );
    // A quarter into the third page, at the current page line (450 px).
    act(() => {
      scrollY = 2 * 1000 + 250 - 450;
      window.dispatchEvent(new Event('scroll'));
    });

    vi.stubGlobal('innerHeight', 900);
    act(() => resized());
    expect(scrollBy).not.toHaveBeenCalled();

    width = 800;
    act(() => {
      window.dispatchEvent(new Event('scroll'));
      resized();
    });
    // The same quarter of the third page, at the new line (405 px).
    expect(scrollY).toBe(2 * 1600 + 400 - 405);
  });

  it('widens a spread only in a limited column that is not a webtoon', () => {
    vi.stubGlobal('scrollTo', vi.fn());
    // happy-dom drops nested max() widths: a widened page shows by having no max-width.
    const limitOfSpread = (widthMode: CascadeWidthMode, vertical = false, other = { width: 800, height: 1200 }, together = false) => {
      const { container, unmount } = render(
        <CascadeReader
          pages={['/1', '/2']}
          widthMode={widthMode}
          vertical={vertical}
          initialPage={0}
          extraPreloadUrls={[]}
          onPageChange={() => {}}
          onToggleChrome={() => {}}
          onPastEnd={() => {}}
          footer={null}
        />,
      );
      const spread = () => preloader.measure('/1', { width: 2000, height: 1000 });
      const next = () => preloader.measure('/2', other);
      // Decoded together, React has not rendered the first size when the second arrives.
      if (together) act(() => (spread(), next()));
      else {
        act(spread);
        act(next);
      }
      const { maxWidth } = container.querySelector<HTMLElement>('[data-page-index="0"]')!.style;
      unmount();
      return maxWidth;
    };

    expect(limitOfSpread('max-width')).toBe('none');
    expect(limitOfSpread('max-width', true)).toBe('100%');
    expect(limitOfSpread('max-width', false, { width: 800, height: 3000 })).toBe('100%');
    expect(limitOfSpread('max-width', false, { width: 800, height: 3000 }, true)).toBe('100%');
    expect(limitOfSpread('fit-width')).toBe('100%');
    expect(limitOfSpread('original')).toBe('100%');
  });

  it('goes past the end from the bottom with a step or a tap, not with a held key', () => {
    let scrollY = 0;
    const scrollBy = vi.fn();
    const onPastEnd = vi.fn();
    vi.stubGlobal('scrollTo', vi.fn());
    vi.stubGlobal('scrollBy', scrollBy);
    vi.stubGlobal('innerHeight', 1000);
    vi.stubGlobal('innerWidth', 900);
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => scrollY);
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(3000);

    const ref = createRef<ReaderViewHandle>();
    const { getByText } = render(
      <CascadeReader
        ref={ref}
        pages={['/1']}
        widthMode="fit-width"
        vertical={false}
        initialPage={0}
        extraPreloadUrls={[]}
        onPageChange={() => {}}
        onToggleChrome={() => {}}
        onPastEnd={onPastEnd}
        footer={<p>Fin</p>}
      />,
    );
    // The right side goes forward.
    const tapNext = () => fireEvent.click(getByText('Fin'), { clientX: 850 });

    act(() => ref.current?.step(1));
    tapNext();
    expect(scrollBy).toHaveBeenCalledTimes(2);
    expect(onPastEnd).not.toHaveBeenCalled();

    // A fraction of a pixel short still counts.
    scrollY = 1998.5;
    act(() => ref.current?.step(1, { held: true }));
    expect(onPastEnd).not.toHaveBeenCalled();
    act(() => ref.current?.step(1));
    tapNext();
    expect(onPastEnd).toHaveBeenCalledTimes(2);
    expect(scrollBy).toHaveBeenCalledTimes(2);
  });
});

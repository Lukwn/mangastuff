import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CascadeReader } from './cascade-reader';

vi.mock('../use-preloaded-images', () => ({ usePreloadedImages: () => ({ status: new Map(), retry: vi.fn() }) }));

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
        initialPage={0}
        extraPreloadUrls={[]}
        onPageChange={() => {}}
        onToggleChrome={() => {}}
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
});

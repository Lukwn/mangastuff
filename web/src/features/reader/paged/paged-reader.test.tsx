import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { type ComponentProps, createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReaderViewHandle } from '../reader-view';
import { PagedReader } from './paged-reader';

const PAGES = ['/1', '/2'];
const ready = new Map(PAGES.map((url) => [url, 'ready' as const]));
// Sizes a test wants the preloader to report, as if each page had just decoded.
const pageSizes = new Map<string, { width: number; height: number }>();
vi.mock('../use-preloaded-images', async () => {
  const { useEffect } = await import('react');
  return {
    usePreloadedImages: (_wanted: unknown, _concurrency: number, onSize: (url: string, size: object) => void) => {
      useEffect(() => {
        for (const [url, size] of pageSizes) onSize(url, size);
      }, [onSize]);
      return { status: ready, retry: vi.fn() };
    },
  };
});

function renderReader(props: Partial<ComponentProps<typeof PagedReader>> = {}) {
  const ref = createRef<ReaderViewHandle>();
  render(
    <PagedReader
      ref={ref}
      pages={PAGES}
      initialPage={0}
      double={false}
      coverOffset={false}
      rtl={false}
      fitMode="screen"
      trimMargins
      zoomWide
      extraPreloadUrls={[]}
      onPageChange={vi.fn()}
      onToggleChrome={vi.fn()}
      onPastEnd={vi.fn()}
      onBeforeStart={vi.fn()}
      endPanel={<p>the end panel</p>}
      {...props}
    />,
  );
  // A test may pass its own ref, which then replaces this one.
  const handle = props.ref && typeof props.ref === 'object' ? props.ref : ref;
  return () => act(() => handle.current?.step(1));
}

describe('PagedReader', () => {
  afterEach(cleanup);

  it('shows the end panel after the last page', () => {
    const forward = renderReader();
    forward();
    forward();
    expect(screen.getByText('the end panel')).toBeTruthy();
  });

  it('goes from the last page straight to the end of a finished series', () => {
    const onFinish = vi.fn();
    const forward = renderReader({ onFinish });
    forward();
    expect(onFinish).not.toHaveBeenCalled();
    forward();
    expect(onFinish).toHaveBeenCalledOnce();
    expect(screen.queryByText('the end panel')).toBeNull();
    expect(screen.getByAltText('Página 2')).toBeTruthy();
  });
});

describe('PagedReader with a wide page', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    for (const url of PAGES) pageSizes.set(url, { width: 2000, height: 1400 });
    useViewport(390, 844);
  });

  afterEach(() => {
    cleanup();
    pageSizes.clear();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function useViewport(width: number, height: number) {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(height);
  }

  const wait = () => act(() => vi.advanceTimersByTime(500));
  const shownPage = () => screen.getByRole<HTMLImageElement>('img').alt;
  const transform = () => screen.getByRole('img').parentElement!.style.transform;

  it('shows it whole, then one half and the other, then turns', () => {
    const forward = renderReader();
    expect(transform()).toBe('');
    wait();
    expect(transform()).toBe('translateX(195px) scale(2)');
    forward();
    expect(transform()).toBe('translateX(-195px) scale(2)');
    expect(shownPage()).toBe('Página 1');
    forward();
    expect(shownPage()).toBe('Página 2');
    expect(transform()).toBe('');
  });

  it('is entered by its last half when turning back to it', () => {
    const ref = createRef<ReaderViewHandle>();
    renderReader({ ref, initialPage: 1, rtl: true });
    // Still whole: it turns at once.
    act(() => ref.current?.step(-1));
    expect(shownPage()).toBe('Página 1');
    wait();
    expect(transform()).toBe('translateX(195px) scale(2)');
    act(() => ref.current?.step(-1));
    expect(transform()).toBe('translateX(-195px) scale(2)');
  });

  it('pans on the wheel and on Space although the zoomed page overflows', () => {
    // What a browser measures with the enlarged page clipped.
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(1266);
    const ref = createRef<ReaderViewHandle>();
    renderReader({ ref });
    wait();
    fireEvent.wheel(screen.getByRole('img'), { deltaY: 100 });
    expect(transform()).toBe('translateX(-195px) scale(2)');
    act(() => ref.current?.step(-1, { scrollFirst: true }));
    expect(transform()).toBe('translateX(195px) scale(2)');
  });

  it('does not lose two quick steps', () => {
    const ref = createRef<ReaderViewHandle>();
    renderReader({ ref });
    wait();
    act(() => {
      ref.current?.step(1);
      ref.current?.step(1);
    });
    expect(shownPage()).toBe('Página 2');
  });

  it.each([
    ['on a wide screen', 1920, 1080, true],
    ['with the setting off', 390, 844, false],
  ])('turns at once %s', (_name, width, height, zoomWide) => {
    useViewport(width, height);
    const ref = createRef<ReaderViewHandle>();
    renderReader({ ref, zoomWide });
    wait();
    expect(transform()).toBe('');
    act(() => ref.current?.step(1));
    expect(shownPage()).toBe('Página 2');
  });
});

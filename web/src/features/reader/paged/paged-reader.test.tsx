import { act, cleanup, render, screen } from '@testing-library/react';
import { type ComponentProps, createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReaderViewHandle } from '../reader-view';
import { PagedReader } from './paged-reader';

const PAGES = ['/1', '/2'];
const ready = new Map(PAGES.map((url) => [url, 'ready' as const]));
vi.mock('../use-preloaded-images', () => ({ usePreloadedImages: () => ({ status: ready, retry: vi.fn() }) }));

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
      extraPreloadUrls={[]}
      onPageChange={vi.fn()}
      onToggleChrome={vi.fn()}
      onPastEnd={vi.fn()}
      onBeforeStart={vi.fn()}
      endPanel={<p>the end panel</p>}
      {...props}
    />,
  );
  return () => act(() => ref.current?.step(1));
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

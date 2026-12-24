import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChapterListItemFragment } from '../../graphql/generated/graphql';
import { type FrontVolumes, readFrontPage, rememberFrontPage } from '../../lib/front-page';
import type { Volume } from '../covers/covers-api';
import type { MediaArt } from './anilist-client';
import { useFrontPage } from './use-front-page';

const state = vi.hoisted(() => ({
  art: undefined as unknown,
  settled: false,
  volumes: [] as unknown[],
  loading: false,
  failed: false,
  enabled: false,
}));
vi.mock('./manga-art', () => ({ useMangaArtState: () => ({ art: state.art, settled: state.settled }) }));
vi.mock('../covers/volume-queries', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../covers/volume-queries')>()),
  useVolumes: (_manga: unknown, enabled: boolean) => {
    state.enabled = enabled;
    return {
      volumes: enabled ? state.volumes : [],
      loading: enabled && state.loading,
      failed: state.failed,
      retry: () => undefined,
    };
  },
}));

const art = (bannerImage: string | null): MediaArt => ({
  title: { romaji: null, english: null },
  bannerImage,
  coverImage: { extraLarge: null },
});

const volumes: Volume[] = Array.from({ length: 8 }, (_, at) => ({
  volume: String(at + 1),
  covers: [{ locale: 'ja', imageUrl: `/${at + 1}` }],
  chapters: [at * 10 + 1, at * 10 + 10],
}));
const chapters = Array.from({ length: 80 }, (_, at) => ({
  id: at + 1,
  name: `Chapter ${at + 1}`,
  chapterNumber: at + 1,
  sourceOrder: at + 1,
  isRead: false,
})) as unknown as ChapterListItemFragment[];

const remembered = (chapterId: number, current: string): FrontVolumes => ({
  chapterId,
  current,
  covers: [{ volume: current, url: `/${current}?size=512` }],
});

interface Props {
  chapterId?: number;
  /** Null while it has not arrived. */
  list?: ChapterListItemFragment[] | null;
  failed?: boolean;
  wide?: boolean;
  meta?: { key: string; value: string }[];
  genre?: string[];
}

const render = (initial: Props = {}) =>
  renderHook(
    ({ chapterId = 1, list = chapters, failed = false, wide = true, meta = [], genre = [] }: Props) =>
      useFrontPage(
        { id: 1, title: 'Manga', meta, genre, firstUnreadChapter: { id: chapterId } },
        { chapters: list ?? undefined, failed, wide },
      ),
    { initialProps: initial },
  );

const settle = (bannerImage: string | null = null) => {
  state.art = art(bannerImage);
  state.settled = true;
  state.volumes = volumes;
};

const current = (result: ReturnType<typeof render>['result']) =>
  result.current.front?.kind === 'volumes' ? result.current.front.volumes?.current : undefined;

describe('useFrontPage', () => {
  beforeEach(() => {
    localStorage.clear();
    Object.assign(state, { art: undefined, settled: false, volumes: [], loading: false, failed: false, enabled: false });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('shows the cover to whoever chose it', () => {
    rememberFrontPage({ mangaId: 1, banner: '/banner.jpg' });
    settle('/banner.jpg');
    const own = '0b8f6a52-3c1e-4d0a-9f57-2a4c8e1b7d90';
    expect(render({ meta: [{ key: 'lector.cover', value: own }] }).result.current.front).toEqual({ kind: 'cover' });
    // Only the layout, so that the banner is looked up again without that cover.
    expect(readFrontPage()).toEqual({ mangaId: null, banner: null, volumes: null });
    expect(state.enabled).toBe(false);
  });

  it('keeps the remembered banner during the visit and remembers the new one', () => {
    rememberFrontPage({ mangaId: 1, banner: '/old.jpg' });
    const { result, rerender } = render();
    expect(result.current.front).toEqual({ kind: 'banner', url: '/old.jpg' });
    settle('/new.jpg');
    rerender({});
    expect(result.current.front).toEqual({ kind: 'banner', url: '/old.jpg' });
    expect(readFrontPage()).toEqual({ mangaId: 1, banner: '/new.jpg', volumes: null });
    expect(state.enabled).toBe(false);
  });

  it('waits until AniList has answered', () => {
    rememberFrontPage({ mangaId: 2, banner: '/of-another.jpg' });
    const { result, rerender } = render();
    expect(result.current.front).toBeUndefined();
    settle('/banner.jpg');
    rerender({});
    expect(result.current.front).toEqual({ kind: 'banner', url: '/banner.jpg' });
  });

  it('shows the volumes without a banner, and remembers them', () => {
    settle();
    const { result } = render();
    expect(current(result)).toBe('1');
    expect(readFrontPage()?.volumes?.covers).toHaveLength(7);
  });

  it('asks again about what earlier versions remembered', () => {
    localStorage.setItem('lector.front-banner', '{"mangaId":1,"banner":null}');
    const { result, rerender } = render();
    expect(result.current.front).toBeUndefined();
    settle();
    rerender({});
    expect(result.current.front?.kind).toBe('volumes');
  });

  it('keeps to the cover when there were no volumes to show', () => {
    rememberFrontPage({ mangaId: 1, banner: null, volumes: null });
    settle();
    expect(render().result.current.front).toEqual({ kind: 'cover' });
  });

  it('shows the cover without volumes enough', () => {
    settle();
    state.volumes = volumes.slice(0, 5);
    expect(render().result.current.front).toEqual({ kind: 'cover' });
    expect(readFrontPage()).toEqual({ mangaId: 1, banner: null, volumes: null });
  });

  it('waits for the chapters and the volumes', () => {
    settle();
    state.loading = true;
    const { result, rerender } = render({ list: null });
    expect(result.current.front).toBeUndefined();
    state.loading = false;
    rerender({ list: null });
    expect(result.current.front).toBeUndefined();
    expect(readFrontPage()).toBeNull();
    cleanup();
    expect(render().result.current.front?.kind).toBe('volumes');
  });

  it('does not wait for a list of chapters that failed', () => {
    settle();
    expect(render({ list: null, failed: true }).result.current.front).toEqual({ kind: 'cover' });
    expect(readFrontPage()).toBeNull();
  });

  it('does not look for the volumes of a webtoon', () => {
    settle();
    expect(render({ genre: ['Webtoon'] }).result.current.front).toEqual({ kind: 'cover' });
    expect(state.enabled).toBe(false);
    expect(readFrontPage()).toEqual({ mangaId: 1, banner: null, volumes: null });
  });

  it('asks for nothing and remembers nothing on a phone', () => {
    settle();
    render({ wide: false });
    expect(state.enabled).toBe(false);
    expect(readFrontPage()).toBeNull();
  });

  it('gives up after a while, and late volumes are only remembered', () => {
    vi.useFakeTimers();
    settle();
    state.loading = true;
    const { result, rerender } = render();
    act(() => vi.advanceTimersByTime(2499));
    expect(result.current.front).toBeUndefined();
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.front).toEqual({ kind: 'cover' });
    state.loading = false;
    rerender({});
    expect(result.current.front).toEqual({ kind: 'cover' });
    expect(readFrontPage()?.volumes?.current).toBe('1');
  });

  it('keeps the memory when MangaDex fails', () => {
    rememberFrontPage({ mangaId: 1, banner: null, volumes: remembered(1, '1') });
    settle();
    state.volumes = [];
    state.failed = true;
    const { result } = render();
    expect(current(result)).toBe('1');
    expect(readFrontPage()?.volumes).toEqual(remembered(1, '1'));
  });

  it('moves the lit volume with the next chapter', () => {
    settle();
    const { result, rerender } = render({ chapterId: 10 });
    expect(current(result)).toBe('1');
    rerender({ chapterId: 11 });
    expect(current(result)).toBe('2');
  });

  it('waits a while before showing what was made for another chapter', () => {
    vi.useFakeTimers();
    rememberFrontPage({ mangaId: 1, banner: null, volumes: remembered(1, '1') });
    const { result } = render({ chapterId: 11 });
    expect(result.current.front).toEqual({ kind: 'volumes', volumes: undefined });
    act(() => vi.advanceTimersByTime(2500));
    expect(result.current.front).toEqual({ kind: 'volumes', volumes: remembered(1, '1') });
  });

  it('falls back to the cover when an image does not load', () => {
    rememberFrontPage({ mangaId: 1, banner: '/broken.jpg' });
    const { result } = render();
    act(() => result.current.onError());
    expect(result.current.front).toEqual({ kind: 'cover' });
  });

  it('remembers nothing without art', () => {
    state.settled = true;
    expect(render().result.current.front).toEqual({ kind: 'cover' });
    expect(readFrontPage()).toBeNull();
  });
});

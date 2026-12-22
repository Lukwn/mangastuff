import { useQueryClient } from '@tanstack/react-query';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { useCoverTone } from '../../lib/cover-tone';
import { type Opening, useOpening } from './open-tome';
import { chapterPagesQueryOptions, mangaChaptersQueryOptions } from './reader-queries';
import { useMangaSettings } from './reader-settings';
import { openingPages } from './tome-utils';

const TRAVEL_MS = 480;
const OPEN_MS = 820;
/** The reader is behind: how long to wait for its first page before showing it anyway. */
const READER_WAIT_MS = 2500;
const EASE = 'cubic-bezier(0.5, 0.05, 0.15, 1)';

/** Lives outside the routes, so that it stays while the reader mounts under it. */
export function TomeOpening({ onNavigate }: { onNavigate: (path: string) => void }) {
  const opening = useOpening((state) => state.opening);
  return opening && <Tome key={opening.chapterId} opening={opening} onNavigate={onNavigate} />;
}

function Tome({ opening, onNavigate }: { opening: Opening; onNavigate: (path: string) => void }) {
  const { mangaId, chapterId, startPage, cover, from } = opening;
  const queryClient = useQueryClient();
  const { mode, direction, coverOffset } = useMangaSettings(mangaId);
  // Japanese volumes have the spine on the right.
  const rtl = direction === 'rtl';
  const double = mode === 'double';
  const tone = useCoverTone(cover.startsWith('/') || cover.startsWith(location.origin) ? cover : null);

  const rootRef = useRef<HTMLDivElement>(null);
  const bookRef = useRef<HTMLDivElement>(null);
  const coverRef = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<{ under: string | null; back: string | null }>({ under: null, back: null });

  // The time the cover takes is used to fetch and decode what is under it.
  useEffect(() => {
    let alive = true;
    void queryClient.prefetchQuery(mangaChaptersQueryOptions(mangaId));
    queryClient
      .fetchQuery(chapterPagesQueryOptions(chapterId))
      .then(async (urls) => {
        const wanted = openingPages(urls.length, startPage, { double, coverOffset });
        const load = async (index: number | null) => {
          const url = index === null ? undefined : urls[index];
          if (!url) return null;
          const image = new Image();
          image.src = url;
          await image.decode();
          return url;
        };
        const [under, back] = await Promise.all([load(wanted.under), load(wanted.back)]);
        if (alive) setPages({ under, back });
      })
      .catch(() => undefined); // The reader will say what went wrong.
    return () => {
      alive = false;
    };
  }, [queryClient, mangaId, chapterId, startPage, double, coverOffset]);

  const settings = useRef({ rtl, double, onNavigate });
  useEffect(() => {
    settings.current = { rtl, double, onNavigate };
  });

  useEffect(() => {
    const root = rootRef.current;
    const book = bookRef.current;
    const lid = coverRef.current;
    if (!root || !book || !lid) return;
    const { rtl, double, onNavigate } = settings.current;
    let alive = true;
    let navigated = false;
    const animations: Animation[] = [];
    const animate = (element: HTMLElement, frames: Keyframe[], duration: number) => {
      const animation = element.animate(frames, { duration, easing: EASE, fill: 'both' });
      animations.push(animation);
      return animation.finished;
    };
    const enterReader = () => {
      if (navigated) return;
      navigated = true;
      onNavigate(`/manga/${mangaId}/chapter/${chapterId}`);
    };
    const finish = async () => {
      enterReader();
      const limit = performance.now() + READER_WAIT_MS;
      while (alive && performance.now() < limit && !document.querySelector('img[data-page-index], [data-page-index] img, [data-reader-end]')) {
        await new Promise((resolve) => setTimeout(resolve, 30));
      }
      if (!alive) return;
      await animate(root, [{ opacity: 1 }, { opacity: 0 }], 220).catch(() => undefined);
      if (alive) useOpening.setState({ opening: null });
    };

    const run = async () => {
      // Hidden until its cover can be drawn; it was on screen a moment ago, so it is at once.
      await Promise.race([lid.querySelector('img')?.decode(), new Promise((resolve) => setTimeout(resolve, 200))]).catch(
        () => undefined,
      );
      if (!alive) return;
      root.style.visibility = 'visible';
      const box = lid.getBoundingClientRect();
      // Closed, it sits in the middle of the screen, which in a double page is not where it opens.
      const shift = double ? (rtl ? box.width / 2 : -box.width / 2) : 0;
      const closed = `translate(${shift}px, 0) scale(0.86)`;
      const start = from
        ? `translate(${from.left + from.width / 2 - box.left - box.width / 2}px, ${from.top + from.height / 2 - box.top - box.height / 2}px) scale(${Math.min(from.height / box.height, 1.2)})`
        : `translate(${shift}px, 0) scale(0.6)`;
      void animate(root, [{ backgroundColor: 'rgb(0 0 0 / 0)' }, { backgroundColor: 'rgb(0 0 0 / 1)' }], TRAVEL_MS * 0.7);
      await animate(book, [{ transform: start, opacity: from ? 1 : 0 }, { transform: closed, opacity: 1 }], TRAVEL_MS);
      enterReader();
      void animate(book, [{ transform: closed }, { transform: 'none' }], OPEN_MS);
      await animate(lid, [{ transform: 'rotateY(0deg)' }, { transform: `rotateY(${rtl ? 180 : -180}deg)` }], OPEN_MS);
      await finish();
    };
    // Cancelling an animation rejects its promise: whoever cancels goes on from there.
    run().catch(() => undefined);

    // In a hurry: any key or click goes straight to the page.
    const skip = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!alive) return;
      enterReader();
      useOpening.setState({ opening: null });
    };
    window.addEventListener('keydown', skip, { capture: true });
    root.addEventListener('pointerdown', skip);
    return () => {
      alive = false;
      window.removeEventListener('keydown', skip, { capture: true });
      root.removeEventListener('pointerdown', skip);
      for (const animation of animations) animation.cancel();
    };
  }, [mangaId, chapterId, from]);

  const coverSide = rtl ? 'left-0' : 'right-0';
  return (
    <div ref={rootRef} aria-hidden="true" className="invisible fixed inset-0 z-50 overflow-hidden perspective-[160rem]">
      <div
        ref={bookRef}
        className="absolute inset-0 m-auto transform-3d"
        style={
          {
            '--page-h': double ? 'min(100dvh, 75vw)' : 'min(100dvh, 150vw)',
            height: 'var(--page-h)',
            width: `calc(var(--page-h) * ${double ? 4 / 3 : 2 / 3})`,
          } as CSSProperties
        }
      >
        <Paper url={pages.under} className={`${coverSide} ${double ? 'w-1/2' : 'w-full'}`} />
        <div
          ref={coverRef}
          className={`absolute inset-y-0 transform-3d ${coverSide} ${double ? 'w-1/2' : 'w-full'} ${rtl ? 'origin-right' : 'origin-left'}`}
        >
          <img src={cover} alt="" decoding="sync" className="absolute inset-0 h-full w-full object-cover backface-hidden" />
          {/* Inside of the cover: the page next to the first one, or the endpaper. */}
          <div className="absolute inset-0 rotate-y-180 backface-hidden" style={{ backgroundColor: tone ?? '#262626' }}>
            {double && pages.back && <Paper url={pages.back} className="w-full" />}
          </div>
        </div>
      </div>
    </div>
  );
}

function Paper({ url, className }: { url: string | null; className: string }) {
  return (
    <div className={`absolute inset-y-0 overflow-hidden bg-[#f6f5f1] ${className}`}>
      {url && <img src={url} alt="" decoding="sync" className="h-full w-full bg-black object-contain" />}
    </div>
  );
}

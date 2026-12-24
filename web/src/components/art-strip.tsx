import { useLayoutEffect, useRef } from 'react';
import { crossOriginOf } from '../lib/cross-origin';
import { OneInk } from './one-ink';
import { usePageArt } from './page-art';

/** Height of the navigation bar, 4.25rem. */
const BAR_HEIGHT = 68;

/**
 * Full-width band of art: a cover in one ink and, from `sm` up, in colour at the end. While it shows
 * behind the navigation bar, the bar only takes its corner; once it has gone, the whole width again,
 * so that the content does not show through beside it.
 */
export function ArtStrip({ cover, className }: { cover: string; className: string }) {
  const { setOverArt, onCoverError } = usePageArt();
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const strip = ref.current!;
    if (strip.offsetHeight > 0 && strip.getBoundingClientRect().bottom > BAR_HEIGHT) setOverArt(true);
    const observer = new IntersectionObserver(
      (entries) => {
        const last = entries.at(-1);
        if (last) setOverArt(last.isIntersecting);
      },
      { rootMargin: `-${BAR_HEIGHT}px 0px 0px 0px` },
    );
    observer.observe(strip);
    return () => {
      observer.disconnect();
      setOverArt(false);
    };
  }, [setOverArt]);

  return (
    <div ref={ref} className={`relative -ms-(--edge-start) -me-(--edge-end) overflow-hidden ${className}`}>
      <OneInk cover={cover} className="absolute inset-y-0 left-0 w-full sm:w-[56vw]" />
      {/* After the ink, to cover where they overlap by the width of the scrollbar. */}
      <img
        crossOrigin={crossOriginOf(cover)}
        src={cover}
        alt=""
        onError={onCoverError}
        className="absolute inset-y-0 right-0 h-full w-[44vw] bg-raised object-cover object-[50%_24%] max-sm:hidden"
      />
    </div>
  );
}

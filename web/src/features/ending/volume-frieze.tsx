import { type KeyboardEvent, type PointerEvent, useLayoutEffect, useRef, useState } from 'react';
import type { Volume } from '../covers/covers-api';
import type { VolumeReading } from './series-ending';

/** With more volumes than this the strips would be too thin: the frieze scrolls instead. */
const MAX_FITTING = 24;
/** Width of a closed strip when it scrolls, and the gap between strips, in pixels. */
const STRIP = { narrow: 28, wide: 36, gap: 3 };
/** Width of the open one over the height of the frieze. */
const OPEN_RATIO = 0.7;

const HEIGHT = '[--frieze:clamp(18.75rem,46vw,29.375rem)]';
const OPEN_WIDTH = 'w-[calc(var(--frieze)*0.7)]';

export function VolumeFrieze({
  volumes,
  readings,
  initial,
  locale,
}: {
  volumes: readonly Volume[];
  /** One per volume. */
  readings: readonly VolumeReading[];
  /** The one open at first. */
  initial: number;
  locale: string;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const open = Math.min(picked ?? initial, volumes.length - 1);
  const scrolls = volumes.length > MAX_FITTING;
  const ref = useRef<HTMLDivElement>(null);
  /** The pointer chooses what it is over: scrolling then would move the strips under it. */
  const byPointer = useRef(false);

  // Only when another one opens (a scroll by hand stays where it was left), and only the
  // frieze moves: `scrollIntoView` would scroll the page too.
  useLayoutEffect(() => {
    const frieze = ref.current;
    if (!frieze || !scrolls || byPointer.current) return;
    const strip = window.matchMedia('(min-width: 40rem)').matches ? STRIP.wide : STRIP.narrow;
    const left = open * (strip + STRIP.gap) - (frieze.clientWidth - frieze.clientHeight * OPEN_RATIO) / 2;
    frieze.scrollLeft = Math.max(0, left);
  }, [open, scrolls]);

  const atPointer = (event: PointerEvent) => {
    // With something to scroll, a finger moving over it scrolls.
    if (scrolls && event.pointerType !== 'mouse') return;
    // A finger keeps sending its events to the strip it started on.
    const target = document.elementFromPoint?.(event.clientX, event.clientY) ?? (event.target as Element);
    const index = target.closest<HTMLElement>('[data-volume]')?.dataset.volume;
    if (index === undefined || !ref.current?.contains(target)) return;
    byPointer.current = true;
    setPicked(Number(index));
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const target = {
      ArrowLeft: open - 1,
      ArrowRight: open + 1,
      Home: 0,
      End: volumes.length - 1,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const index = Math.min(Math.max(target, 0), volumes.length - 1);
    byPointer.current = false;
    setPicked(index);
    ref.current?.querySelector<HTMLElement>(`[data-volume="${index}"]`)?.focus({ preventScroll: true });
  };

  const shown = volumes[open];
  return (
    <>
      <div
        ref={ref}
        role="group"
        aria-label={`Los ${volumes.length} tomos`}
        onPointerMove={atPointer}
        onPointerDown={atPointer}
        onKeyDown={onKeyDown}
        className={`bleed no-scrollbar flex h-(--frieze) cursor-pointer gap-0.75 px-0! ${HEIGHT} ${
          scrolls ? 'overflow-x-auto' : 'touch-pan-y'
        }`}
      >
        {volumes.map(({ volume, covers }, index) => {
          const cover = covers.find((item) => item.locale === locale) ?? covers[0];
          const on = index === open;
          return (
            <button
              key={volume}
              type="button"
              data-volume={index}
              tabIndex={on ? 0 : -1}
              aria-pressed={on}
              aria-label={`Tomo ${volume}${readings[index]?.caption ? `. ${readings[index].caption}` : ''}`}
              onClick={() => {
                byPointer.current = false;
                setPicked(index);
              }}
              onFocus={(event) => {
                // A click focuses too, and the pointer has chosen already.
                if (event.currentTarget.matches(':focus-visible')) {
                  byPointer.current = false;
                  setPicked(index);
                }
              }}
              className={`relative h-full overflow-hidden bg-raised transition-[flex-basis,flex-grow,width] duration-450 ease-out focus-visible:-outline-offset-4 ${
                on
                  ? `${OPEN_WIDTH} shrink-0 grow-0 basis-[calc(var(--frieze)*0.7)]`
                  : scrolls
                    ? 'shrink-0 basis-7 sm:basis-9'
                    : 'min-w-0 flex-1'
              }`}
            >
              <img
                src={`${cover?.imageUrl}?size=512`}
                alt=""
                loading="lazy"
                decoding="async"
                className={`pointer-events-none absolute top-0 left-1/2 h-full max-w-none origin-top -translate-x-1/2 object-cover object-[50%_10%] transition-[scale] duration-450 ease-out ${OPEN_WIDTH} ${
                  on ? 'scale-100' : 'scale-155'
                }`}
              />
            </button>
          );
        })}
      </div>
      <p aria-live="polite" className="flex min-h-17.5 flex-wrap items-baseline gap-x-4.5 pt-4">
        <b className="title text-[2.75rem] whitespace-nowrap">Tomo {shown?.volume}</b>
        <span className="text-soft">{readings[open]?.caption}</span>
      </p>
    </>
  );
}

import { useLayoutEffect, useRef, useState } from 'react';
import { type CoverPrint, knownPrint, printCover } from '../lib/cover-print';

/**
 * A cover printed in black over its own colour. Decoration only. Its pixels are read, so it takes
 * any cover that can be: this server's or AniList's.
 */
export function OneInk({
  cover,
  className,
  position = '50% 42%',
  paper,
}: {
  cover: string | null | undefined;
  className: string;
  position?: string;
  /** Printed over this colour instead of the cover's own. */
  paper?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [painted, setPainted] = useState<{ cover: string; paper: string }>();

  useLayoutEffect(() => {
    if (!cover) return;
    const paint = ({ paper, ink }: CoverPrint) => {
      const target = canvas.current!;
      target.width = ink.width;
      target.height = ink.height;
      target.getContext('2d')?.drawImage(ink, 0, 0);
      setPainted({ cover, paper });
    };
    const known = knownPrint(cover);
    if (known) {
      paint(known);
      return;
    }
    let alive = true;
    // Not before it is on screen: where it is hidden (phones) it must not download or compute.
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void printCover(cover).then((print) => {
        if (alive && print) paint(print);
      });
    });
    observer.observe(box.current!);
    return () => {
      alive = false;
      observer.disconnect();
    };
  }, [cover]);

  if (!cover) return null;
  // A known one is opaque from the first render, so it does not fade in.
  const background = paper ?? (painted?.cover === cover ? painted.paper : knownPrint(cover)?.paper);

  return (
    <div
      ref={box}
      aria-hidden="true"
      className={`overflow-hidden transition-opacity duration-300 ${background ? '' : 'opacity-0'} ${className}`}
      style={{ backgroundColor: background }}
    >
      <canvas ref={canvas} className="h-full w-full object-cover" style={{ objectPosition: position }} />
    </div>
  );
}

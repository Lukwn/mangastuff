import { useCallback, useState } from 'react';
import { type Print, printOfImage } from '../lib/cover-tone';

/** Kept while the app runs, so that the next page paints at once. */
const prints = new Map<string, Print>();

/**
 * A cover enlarged and printed in black over its own colour. Decoration only. Its pixels are read, so
 * it only takes covers served by this origin (`coverOf`): others would taint the canvas.
 */
export function OneInk({
  cover,
  className,
  position = '50% 42%',
  zoom = 1,
}: {
  cover: string | null | undefined;
  className: string;
  position?: string;
  zoom?: number;
}) {
  const [, setRead] = useState<string>();
  const [failed, setFailed] = useState<string>();

  const read = useCallback(
    (image: HTMLImageElement) => {
      if (!cover || prints.has(cover)) return;
      const print = printOfImage(image);
      if (!print) return;
      prints.set(cover, print);
      setRead(cover);
    },
    [cover],
  );
  // An image already in cache may have loaded before React listens.
  const readIfComplete = useCallback(
    (image: HTMLImageElement | null) => {
      if (image?.complete && image.naturalWidth > 0) read(image);
    },
    [read],
  );

  if (!cover) return null;
  const print = prints.get(cover);
  const shown = print !== undefined && failed !== cover;

  return (
    <div
      aria-hidden="true"
      className={`isolate overflow-hidden transition-opacity duration-300 ${shown ? '' : 'opacity-0'} ${className}`}
      style={{ backgroundColor: print?.paper }}
    >
      <img
        key={cover}
        ref={readIfComplete}
        src={cover}
        alt=""
        onLoad={(event) => read(event.currentTarget)}
        onError={() => setFailed(cover)}
        className="h-full w-full object-cover mix-blend-multiply"
        style={{
          objectPosition: position,
          ...(zoom !== 1 && { transform: `scale(${zoom})`, transformOrigin: position }),
          filter: `grayscale(1) brightness(${print?.exposure ?? 1}) contrast(1.7)`,
        }}
      />
    </div>
  );
}

import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Clip } from './clips-api';
import { layoutWall } from './wall-layout';

const ENTRANCE_MS = 1000;
const ENTRANCE_STEP_MS = 28;
const ENTRANCE_MAX_DELAY_MS = 420;

const describe = (clip: Clip) => `${clip.mangaTitle}, ${clip.chapterName}, página ${clip.page + 1}`;

/** Clippings in justified rows, edge to edge. `label` is what slides in over each one. */
export function Wall({
  clips,
  restoredId = null,
  onOpen,
  label,
  name = describe,
}: {
  clips: readonly Clip[];
  restoredId?: string | null;
  onOpen: (clip: Clip) => void;
  label: (clip: Clip) => ReactNode;
  /** Accessible name of each one. */
  name?: (clip: Clip) => string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  // Measured before the first paint, so that nothing moves once it is on screen.
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    setWidth(element.clientWidth);
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const [entering, setEntering] = useState(true);
  useEffect(() => {
    const id = window.setTimeout(() => setEntering(false), ENTRANCE_MS);
    return () => window.clearTimeout(id);
  }, []);

  const { boxes, height } = useMemo(
    () => layoutWall(clips.map((clip) => ({ clip, ratio: clip.width / clip.height })), width),
    [clips, width],
  );

  return (
    <div ref={ref} className="relative -ms-(--edge-start) -me-(--edge-end)" style={{ height }}>
      {boxes.map(({ item: { clip }, ...box }, index) => (
        <button
          key={clip.id}
          type="button"
          onClick={() => onOpen(clip)}
          aria-label={name(clip)}
          className={`group absolute overflow-hidden bg-solid text-left transition-[opacity,translate,scale] duration-500 ease-out ${
            entering ? 'starting:translate-y-3.5 starting:opacity-0' : ''
          } ${clip.id === restoredId ? 'starting:scale-[1.18] starting:opacity-0' : ''}`}
          style={{
            left: box.x,
            top: box.y,
            width: box.width,
            height: box.height,
            transitionDelay: entering ? `${Math.min(index * ENTRANCE_STEP_MS, ENTRANCE_MAX_DELAY_MS)}ms` : undefined,
          }}
        >
          <img
            src={clip.imageUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="block h-full w-full object-cover transition-[scale] duration-500 ease-out group-hover:scale-[1.025]"
          />
          <span className="absolute bottom-0 left-0 block max-w-[92%] translate-y-[101%] bg-ground pt-2 pr-3.5 transition-[translate] duration-250 ease-out group-hover:translate-y-0 group-focus-visible:translate-y-0">
            {label(clip)}
          </span>
        </button>
      ))}
    </div>
  );
}

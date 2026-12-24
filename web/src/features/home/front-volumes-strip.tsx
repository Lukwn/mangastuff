import { type Ref, useCallback, useRef, useState } from 'react';
import type { FrontVolumes } from '../../lib/front-page';

/** Whole covers side by side: the volume being read in colour, the others dimmed. */
export function FrontVolumesStrip({
  volumes,
  onError,
  currentRef,
}: {
  volumes: FrontVolumes;
  onError: () => void;
  /** The cover of the current volume, for the tome to start from. */
  currentRef: Ref<HTMLImageElement>;
}) {
  const strip = useRef<HTMLDivElement | null>(null);
  // They fade in together; covers already in cache are there from the start. Once shown, the
  // strip stays while a cover arrives because another volume was reached.
  const [shown, setShown] = useState(false);
  const showIfComplete = useCallback((node: HTMLDivElement | null) => {
    strip.current = node;
    if (node && [...node.querySelectorAll('img')].every((image) => image.complete)) setShown(true);
  }, []);

  return (
    <div
      ref={showIfComplete}
      className={`flex h-full transition-opacity duration-300 ${shown ? 'opacity-100' : 'opacity-0'}`}
    >
      {volumes.covers.map(({ volume, url }) => {
        const current = Number(volume) === Number(volumes.current);
        return (
          <img
            key={volume}
            ref={current ? currentRef : undefined}
            src={url}
            onLoad={() => showIfComplete(strip.current)}
            onError={onError}
            alt=""
            decoding="async"
            className={`h-full min-w-0 flex-1 object-cover ${current ? '' : 'brightness-45 grayscale'}`}
          />
        );
      })}
    </div>
  );
}

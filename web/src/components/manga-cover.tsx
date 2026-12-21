import { type ReactNode, useState } from 'react';

interface MangaCoverProps {
  title: string;
  thumbnailUrl: string | null | undefined;
  /** Overlays (badges) drawn on top of the cover. */
  children?: ReactNode;
}

/**
 * 2:3 cover box: lazy image (grids can be long), first letter of the title when the
 * cover is missing or fails to load.
 */
export function MangaCover({ title, thumbnailUrl, children }: MangaCoverProps) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="relative aspect-[2/3] overflow-hidden rounded-lg bg-neutral-900">
      {thumbnailUrl && !failed ? (
        <img
          src={thumbnailUrl}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      ) : (
        <div className="flex h-full items-center justify-center p-3 text-center text-3xl font-semibold text-neutral-700">
          {title.slice(0, 1).toUpperCase()}
        </div>
      )}
      {children}
    </div>
  );
}

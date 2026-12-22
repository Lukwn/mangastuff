import { useState } from 'react';

/**
 * Artwork behind the top of a page: the blurred cover at once and, when there is one, the
 * banner over it as soon as it loads. The bottom dissolves into the page as screentone.
 */
export function Backdrop({ cover, banner }: { cover: string | null | undefined; banner?: string | null | undefined }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div aria-hidden="true" className="absolute inset-0 -z-10 overflow-hidden">
      {cover && (
        <img src={cover} alt="" className="absolute inset-0 h-full w-full scale-125 object-cover opacity-60 blur-2xl saturate-150" />
      )}
      {banner && !failed && (
        <img
          src={banner}
          alt=""
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`absolute inset-0 h-full w-full object-cover object-[50%_20%] transition-opacity duration-700 ${loaded ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
      <div className="absolute inset-0 bg-linear-to-t from-ground via-ground/70 via-40% to-ground/15" />
      <div className="absolute inset-y-0 left-0 w-3/4 bg-linear-to-r from-ground/80 to-transparent" />
      <div className="halftone absolute inset-x-0 bottom-0 h-[8.25rem]" />
    </div>
  );
}

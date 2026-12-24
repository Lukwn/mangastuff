import type { ReactNode } from 'react';
import { ArtStrip } from './art-strip';
import { usePageArt } from './page-art';

/** Shared by the strip and what holds its room while the library loads. */
const STRIP = 'h-[46svh] sm:h-[62svh]';

/** A page with nothing to show: its title, cut out of a cover, and what can be done. */
export function ArtPage({ title, detail, children }: { title: string; detail?: ReactNode; children?: ReactNode }) {
  const { cover, pending } = usePageArt();
  const art = cover !== null || pending;
  return (
    <div className={art ? '-mt-(--page-top)' : undefined}>
      {cover !== null ? (
        <ArtStrip cover={cover} className={STRIP} />
      ) : (
        pending && <div aria-hidden="true" className={STRIP} />
      )}
      <h1
        className={`title w-fit text-[4rem] text-balance sm:text-8xl ${
          art
            ? 'relative -ms-(--edge-start) -mt-[3.4rem] bg-ground ps-(--edge-start) pe-[0.16em] pt-[0.14em] sm:-mt-[5.4rem]'
            : ''
        }`}
      >
        {title}
      </h1>
      {detail && <p className="mt-3 max-w-md text-soft">{detail}</p>}
      {children && <div className="mt-6 flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

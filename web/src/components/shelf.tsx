import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './icon';

/**
 * Horizontal row of covers that runs to the edges of the page. Swiped on touch screens;
 * with a mouse, arrows appear over the side that has more.
 */
export function Shelf({ children }: { children: ReactNode }) {
  const listRef = useRef<HTMLUListElement>(null);
  const [more, setMore] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    const left = list.scrollLeft > 8;
    const right = list.scrollLeft + list.clientWidth < list.scrollWidth - 8;
    setMore((current) => (current.left === left && current.right === right ? current : { left, right }));
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, [measure, children]);

  const scroll = (direction: -1 | 1) => {
    const list = listRef.current;
    list?.scrollBy({ left: direction * list.clientWidth * 0.8, behavior: 'smooth' });
  };

  return (
    <div className="group/shelf relative">
      <ul
        ref={listRef}
        onScroll={measure}
        className="bleed no-scrollbar flex snap-x snap-proximity gap-3 overflow-x-auto pt-1 pb-2 sm:gap-4"
      >
        {children}
      </ul>
      {more.left && <Arrow side="left" onClick={() => scroll(-1)} />}
      {more.right && <Arrow side="right" onClick={() => scroll(1)} />}
    </div>
  );
}

function Arrow({ side, onClick }: { side: 'left' | 'right'; onClick: () => void }) {
  return (
    <button
      type="button"
      // The covers can be reached with Tab; this is only a shortcut for the mouse.
      tabIndex={-1}
      aria-hidden="true"
      onClick={onClick}
      className={`absolute top-[calc(50%-3.25rem)] z-10 hidden h-20 w-12 items-center justify-center bg-ground text-fg opacity-0 transition-[opacity,background-color,color] duration-150 group-hover/shelf:opacity-100 hover:bg-obi hover:text-ground pointer-fine:flex ${
        side === 'left' ? '-left-(--edge-start)' : '-right-(--edge-end)'
      }`}
    >
      <Icon name={side} className="size-6" />
    </button>
  );
}

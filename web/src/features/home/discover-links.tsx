import type { DiscoverSort, DiscoverStatus } from './anilist-client';

/** A catalog that one of the big links opens. */
export interface DiscoverTarget {
  sort: DiscoverSort;
  status?: DiscoverStatus;
  /** With the genre filters unfolded. */
  genres?: boolean;
}

const LINKS: readonly { label: string; target: DiscoverTarget }[] = [
  { label: 'En emisión', target: { sort: 'POPULAR', status: 'RELEASING' } },
  { label: 'Mejor valorados', target: { sort: 'SCORE' } },
  { label: 'Por género o tema', target: { sort: 'TRENDING', genres: true } },
  { label: 'Todos los estrenos', target: { sort: 'NEW' } },
];

export function DiscoverLinks({ className, onOpen }: { className: string; onOpen: (target: DiscoverTarget) => void }) {
  return (
    <nav aria-label="Más en Descubrir" className={`grid grid-cols-1 md:grid-cols-2 md:gap-x-10 lg:gap-x-20 ${className}`}>
      {LINKS.map(({ label, target }) => (
        <button
          key={label}
          type="button"
          onClick={() => onOpen(target)}
          className="title flex items-baseline justify-between gap-4 border-t border-line pt-6 pb-5 text-left text-[2.9rem] transition-colors duration-150 last:border-b hover:text-obi md:text-[clamp(2.6rem,4.4vw,6.5rem)] md:[&:nth-last-child(2)]:border-b"
        >
          {label}
          <span aria-hidden="true">→</span>
        </button>
      ))}
    </nav>
  );
}

import type { CSSProperties, ReactNode } from 'react';
import { textWidth } from '../lib/title-size';

/** What is printed on the spine of a volume. Fills its parent, which gives size and colours. */
export function SpineFace({
  title,
  total,
  art,
  className = '',
}: {
  title: string;
  /** Number of the last chapter. */
  total: string | null;
  /** An element with `SPINE_ART` (`lib/spine.ts`). */
  art: ReactNode;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`absolute inset-0 flex flex-col items-center shadow-[inset_5px_0_8px_-4px_rgb(255_255_255/0.35),inset_-8px_0_12px_-5px_rgb(0_0_0/0.5)] ${className}`}
    >
      {art}
      {/* Long titles are printed smaller, as on a real spine, and only then cut short. */}
      <span className="@container-size mt-3 flex min-h-0 w-full flex-1 justify-center">
        <span
          className="title max-h-full truncate text-[length:clamp(1.125rem,96cqh/var(--length),1.875rem)] leading-none [writing-mode:vertical-rl] sm:text-[length:clamp(1.125rem,96cqh/var(--length),2.125rem)]"
          style={{ '--length': textWidth(title).toFixed(2) } as CSSProperties}
        >
          {title}
        </span>
      </span>
      <span className="title py-3 text-xl sm:text-[1.4375rem]">{total}</span>
    </span>
  );
}

import { type KeyboardEvent, useLayoutEffect, useRef } from 'react';
import { type VolumeGroup, groupTitle } from './volume-groups';

export const SHELF_WIDTH = 'w-22 shrink-0 sm:w-28';

function readState({ read, total }: VolumeGroup): string {
  if (read === 0) return 'sin leer';
  return read === total ? 'leído' : `${read} de ${total} leídos`;
}

/** Short enough to go under a cover. */
function shortTitle({ volume, after, before }: VolumeGroup): string {
  if (volume !== null) return volume;
  if (after !== null && before !== null) return `Entre ${after} y ${before}`;
  return after !== null ? `Tras ${after}` : `Antes de ${before}`;
}

export function VolumeShelf({
  groups,
  covers,
  open,
  onOpen,
}: {
  groups: readonly VolumeGroup[];
  covers: ReadonlyMap<string, string>;
  /** Key of the open one. */
  open: string;
  onOpen: (key: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  /** A click chooses what is in sight already: centring would move it from under the pointer. */
  const clicked = useRef(false);

  // Only the strip moves: `scrollIntoView` would scroll the page too.
  useLayoutEffect(() => {
    const strip = ref.current;
    const item = strip?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!strip || !item || clicked.current) return;
    strip.scrollLeft = Math.max(0, item.offsetLeft - (strip.clientWidth - item.offsetWidth) / 2);
  }, [open]);

  const onKeyDown = (event: KeyboardEvent) => {
    const index = groups.findIndex((group) => group.key === open);
    const target = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: groups.length - 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const next = Math.min(Math.max(target, 0), groups.length - 1);
    clicked.current = false;
    onOpen(groups[next]!.key);
    ref.current?.querySelectorAll('button')[next]?.focus({ preventScroll: true });
  };

  return (
    <div
      ref={ref}
      role="group"
      aria-label="Tomos"
      onKeyDown={onKeyDown}
      className="bleed no-scrollbar relative flex items-start gap-2 overflow-x-auto py-1"
    >
      {groups.map((group) => {
        const on = group.key === open;
        const cover = covers.get(group.key);
        const done = group.read === group.total;
        return (
          <button
            key={group.key}
            type="button"
            tabIndex={on ? 0 : -1}
            aria-pressed={on}
            aria-label={`${groupTitle(group)}, ${readState(group)}`}
            onClick={() => {
              clicked.current = true;
              onOpen(group.key);
            }}
            className={`${SHELF_WIDTH} group text-left`}
          >
            <span
              data-open-volume={on ? '' : undefined}
              className={`relative block aspect-[2/3] overflow-hidden bg-raised ${
                on
                  ? 'after:absolute after:inset-0 after:border-4 after:border-fg after:shadow-[inset_0_0_0_3px_var(--color-ground)]'
                  : ''
              }`}
            >
              <span
                className={`flex h-full w-full items-center justify-center transition-opacity group-hover:opacity-80 ${done && !on ? 'opacity-45' : ''}`}
              >
                {cover ? (
                  <img src={`${cover}?size=256`} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                ) : (
                  <span className="title text-[2.75rem]">{group.volume ?? '···'}</span>
                )}
              </span>
              {group.read > 0 && !done && (
                <span
                  data-testid="volume-progress"
                  className="absolute bottom-0 left-0 h-1.5 bg-obi"
                  style={{ width: `${(group.read / group.total) * 100}%` }}
                />
              )}
            </span>
            <span
              className={`title mt-2 block truncate ${group.volume === null ? 'text-[1.25rem]' : 'text-[1.75rem]'} ${on ? 'text-fg' : 'text-faint'}`}
            >
              {shortTitle(group)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

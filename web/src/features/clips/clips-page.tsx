import { useQuery } from '@tanstack/react-query';
import { type KeyboardEvent, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { Bookmarks } from './bookmarks';
import { ClipWall } from './clip-wall';
import { bookmarksQueryOptions, clipsQueryOptions } from './clips-queries';

const TAB_PARAM = 'ver';
const TABS = [
  { id: 'recortes', label: 'Recortes' },
  { id: 'marcadores', label: 'Marcadores' },
] as const;

type TabId = (typeof TABS)[number]['id'];

export function ClipsPage() {
  const [params, setParams] = useSearchParams();
  const active: TabId = params.get(TAB_PARAM) === 'marcadores' ? 'marcadores' : 'recortes';
  const clips = useQuery(clipsQueryOptions());
  const bookmarks = useQuery(bookmarksQueryOptions());
  const tabRefs = useRef(new Map<TabId, HTMLButtonElement>());

  const counts: Record<TabId, number | undefined> = {
    recortes: clips.data?.length,
    marcadores: bookmarks.data?.filter((chapter) => chapter.isBookmarked).length,
  };

  const select = (tab: TabId) =>
    setParams(
      (current) => {
        if (tab === 'marcadores') current.set(TAB_PARAM, tab);
        else current.delete(TAB_PARAM);
        return current;
      },
      { replace: true, preventScrollReset: true },
    );

  const onKeyDown = (event: KeyboardEvent) => {
    const index = TABS.findIndex((tab) => tab.id === active);
    const target = {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      Home: 0,
      End: TABS.length - 1,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const { id } = TABS[(target + TABS.length) % TABS.length]!;
    select(id);
    tabRefs.current.get(id)?.focus();
  };

  return (
    <section>
      <h1 className="sr-only">Recortes y marcadores</h1>
      <div
        role="tablist"
        onKeyDown={onKeyDown}
        className="flex gap-[0.22em] text-[min(3.5rem,12.1vw)] whitespace-nowrap sm:text-[min(6rem,11.2vw)]"
      >
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            ref={(element) => {
              if (element) tabRefs.current.set(id, element);
            }}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={active === id}
            aria-controls="clips-panel"
            tabIndex={active === id ? 0 : -1}
            onClick={() => select(id)}
            className={`title transition-colors ${active === id ? 'text-fg' : 'text-fg/30 hover:text-obi'}`}
          >
            {label}
            {counts[id] !== undefined && (
              <sup className="relative top-[0.05em] ml-[0.16em] align-top text-[0.4em] tracking-normal text-faint tabular-nums">
                {counts[id]}
              </sup>
            )}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="clips-panel" aria-labelledby={`tab-${active}`} className="mt-5 sm:mt-6">
        {active === 'recortes' ? <ClipWall query={clips} /> : <Bookmarks query={bookmarks} />}
      </div>
    </section>
  );
}

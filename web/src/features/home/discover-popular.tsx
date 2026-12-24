import { type CSSProperties, useRef, useState } from 'react';
import type { DiscoverMedia } from './anilist-client';
import { genresLabel } from './discover-layout';
import { preferredTitle } from './home-utils';

/** From `lg` up, pointing at a row changes the big cover. */
const WIDE = '(min-width: 64rem)';

const bigCoverOf = (media: DiscoverMedia) => media.coverImage.extraLarge ?? media.coverImage.large;

/** The ranking, printed on a white page. */
export function DiscoverPopular({
  items,
  mixedOrigins,
  className,
  onSelect,
  onSeeAll,
}: {
  items: readonly DiscoverMedia[];
  mixedOrigins: boolean;
  className: string;
  onSelect: (media: DiscoverMedia) => void;
  onSeeAll: () => void;
}) {
  /** The row printed black, and the one whose cover is shown: it waits for the image. */
  const [pointedId, setPointedId] = useState<number>();
  const [shownId, setShownId] = useState<number>();
  const request = useRef(0);

  const first = items[0];
  if (!first) return null;
  const pointed = items.find((item) => item.id === pointedId) ?? first;
  const shownAt = Math.max(0, items.findIndex((item) => item.id === shownId));
  const shown = items[shownAt] ?? first;
  const shownCover = bigCoverOf(shown);

  const point = (media: DiscoverMedia) => {
    if (!matchMedia(WIDE).matches) return;
    setPointedId(media.id);
    const current = ++request.current;
    const show = () => {
      if (current === request.current) setShownId(media.id);
    };
    const cover = bigCoverOf(media);
    if (!cover) {
      show();
      return;
    }
    const image = new Image();
    image.src = cover;
    // A cover that fails leaves the one there is.
    void image.decode().then(show, () => {});
  };

  const rows = {
    '--rows': Math.ceil(items.length / 2),
    '--rows-narrow': Math.ceil((items.length - 1) / 2),
  } as CSSProperties;

  return (
    <section
      aria-labelledby="popular-heading"
      className={`-ms-(--edge-start) -me-(--edge-end) bg-fg ps-(--edge-start) pe-(--edge-end) py-12 text-ground xl:py-20 ${className}`}
    >
      <h3 id="popular-heading" className="title mb-6 text-[4.4rem] md:mb-12 md:text-[clamp(5rem,9.4vw,15rem)]">
        Popular
      </h3>
      <div className="grid grid-cols-1 gap-7 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8 xl:grid-cols-[24rem_minmax(0,1fr)] xl:gap-12 min-[131.25rem]:grid-cols-[45rem_minmax(0,1fr)] min-[131.25rem]:gap-20">
        <div className="min-w-0">
          <div className="grid grid-cols-[11.5rem_minmax(0,1fr)] items-end gap-6 lg:grid-cols-[10.5rem_minmax(0,1fr)] lg:gap-3 xl:grid-cols-[15rem_minmax(0,1fr)] xl:gap-6 min-[131.25rem]:grid-cols-[24rem_minmax(0,1fr)]">
            <button
              type="button"
              onClick={() => onSelect(shown)}
              aria-label={`${shownAt + 1}. ${preferredTitle(shown)}`}
              className="block aspect-[2/3] bg-ground/10 focus-visible:outline-ground"
            >
              {shownCover && <img src={shownCover} alt="" loading="lazy" className="h-full w-full object-cover" />}
            </button>
            {/* Two figures are printed smaller, so that the cover keeps its width. */}
            <span
              aria-hidden="true"
              className={`title leading-[0.72] ${
                shownAt < 9
                  ? 'text-[13rem] lg:text-[9rem] xl:text-[13rem] min-[131.25rem]:text-[27rem]'
                  : 'text-[9rem] lg:text-[4.5rem] xl:text-[9rem] min-[131.25rem]:text-[21rem]'
              }`}
            >
              {shownAt + 1}
            </span>
          </div>
          {/* From `lg` up, its row in the list says it. */}
          <p aria-hidden="true" className="mt-4 text-xl leading-tight font-bold wrap-break-word lg:hidden">
            {preferredTitle(first)}
          </p>
          <p className="mt-2 font-semibold lg:mt-4 min-[131.25rem]:text-lg">
            Lo más popular en AniList estos días, sin lo que ya tienes.
          </p>
          <button
            type="button"
            onClick={onSeeAll}
            className="mt-3 font-bold underline decoration-2 underline-offset-4 hover:decoration-4 focus-visible:outline-ground"
          >
            Ver la lista completa
          </button>
        </div>

        <ol
          style={rows}
          className="grid grid-cols-1 content-start border-b-3 border-ground sm:grid-flow-col sm:grid-cols-2 sm:grid-rows-[repeat(var(--rows-narrow),auto)] sm:gap-x-6 lg:grid-rows-[repeat(var(--rows),auto)] min-[106.25rem]:gap-x-10 min-[131.25rem]:gap-x-16"
        >
          {items.map((media, index) => {
            const active = media.id === pointed.id;
            const genres = genresLabel(media, 2, mixedOrigins);
            return (
              // Below `lg` the first one is only the big cover.
              <li key={media.id} className={`min-w-0 border-t-3 border-ground ${index === 0 ? 'max-lg:hidden' : ''}`}>
                <button
                  type="button"
                  onClick={() => onSelect(media)}
                  onPointerEnter={() => point(media)}
                  onFocus={() => point(media)}
                  className={`grid h-full w-full grid-cols-[3.9rem_3.4rem_minmax(0,1fr)] items-center gap-4 py-2.5 text-left -outline-offset-4 transition-[padding] duration-200 focus-visible:outline-ground lg:grid-cols-[3.75rem_3rem_minmax(0,1fr)] lg:gap-3 xl:grid-cols-[4.6rem_3.8rem_minmax(0,1fr)] xl:gap-4 min-[131.25rem]:grid-cols-[7.4rem_5.8rem_minmax(0,1fr)] min-[131.25rem]:gap-6 min-[131.25rem]:py-4 ${
                    active ? 'lg:bg-ground lg:px-3 lg:text-fg lg:focus-visible:outline-fg' : ''
                  }`}
                >
                  <span className="title text-[4.5rem] leading-[0.8] xl:text-[5.6rem] min-[131.25rem]:text-[8.5rem]">
                    {index + 1}
                  </span>
                  <span className="block aspect-[2/3] bg-ground/10">
                    {media.coverImage.large && (
                      <img src={media.coverImage.large} alt="" loading="lazy" className="h-full w-full object-cover" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="line-clamp-2 leading-tight font-bold wrap-break-word xl:text-lg min-[131.25rem]:text-2xl">
                      {preferredTitle(media)}
                    </span>
                    {genres && (
                      <span className="mt-1 block text-[0.8125rem] opacity-70 min-[131.25rem]:text-base">{genres}</span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

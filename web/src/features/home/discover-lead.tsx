import { useId } from 'react';
import { Link } from 'react-router';
import { OneInk } from '../../components/one-ink';
import { buttonClass } from '../../components/styles';
import { paperOf } from '../../lib/cover-tone';
import { crossOriginOf } from '../../lib/cross-origin';
import { titleSize } from '../../lib/title-size';
import type { DiscoverMedia } from './anilist-client';
import { authorsLabel, genresLabel, leadReason, volumeCount, volumesLabel } from './discover-layout';
import { preferredTitle, searchTitles } from './home-utils';

/** Black small print has to be read on it. */
const TEXT_CONTRAST = 4.5;
const NO_COLOUR = 'rgb(212 212 212)';

// Shared with the skeleton, which must take the same room.
const PAGE = '-ms-(--edge-start) -me-(--edge-end) grid grid-cols-1 md:grid-cols-[23.4375%_minmax(0,1fr)]';
const COVER_SHAPE = 'aspect-[3/4] md:aspect-[2/3]';

export function DiscoverLeadSkeleton() {
  return (
    <div className={PAGE} aria-busy="true" aria-label="Cargando sugerencias">
      <div className={`skeleton ${COVER_SHAPE}`} />
      <div className="skeleton max-md:h-90" />
    </div>
  );
}

/** The first suggestion: its cover, its whole illustration and a page of flat colour. */
export function DiscoverLead({
  media,
  reasons,
  genreLabels,
  mixedOrigins,
  onSelect,
}: {
  media: DiscoverMedia;
  reasons: readonly string[];
  /** Of the library, for a suggestion without reasons. */
  genreLabels: readonly string[];
  mixedOrigins: boolean;
  onSelect: (media: DiscoverMedia) => void;
}) {
  const headingId = useId();
  const title = preferredTitle(media);
  const altTitles = searchTitles(media);
  const cover = media.coverImage.extraLarge ?? media.coverImage.large;
  const paper = media.coverImage.color ? paperOf(media.coverImage.color, TEXT_CONTRAST) : NO_COLOUR;

  const authors = authorsLabel(media);
  const status = volumesLabel(media);
  const volumes = volumeCount(media);
  const score = media.averageScore;
  const facts = [
    ['Autor', authors],
    [volumes === null ? 'Estado' : 'Tomos', status],
    ['Género', genresLabel(media, 3, mixedOrigins)],
    ['Nota', score === null ? null : `${score} sobre 100`],
  ].filter((fact): fact is [string, string] => Boolean(fact[1]));
  const summary = [
    authors,
    volumes === null ? status?.toLowerCase() : `${volumes} ${volumes === 1 ? 'tomo' : 'tomos'}`,
    score === null ? null : `nota ${score}`,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <section aria-labelledby={headingId} className={`${PAGE} text-ground md:grid-rows-[auto_1fr]`} style={{ backgroundColor: paper }}>
      {/* As tall as the text needs: the cover fills its column. */}
      <div className="relative md:row-span-2">
        <div className={COVER_SHAPE} />
        <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => onSelect(media)} className="absolute inset-0">
          {cover && <img crossOrigin={crossOriginOf(cover)} src={cover} alt="" className="h-full w-full object-cover" />}
        </button>
      </div>

      <div
        className={`relative aspect-[1900/400] overflow-hidden max-md:hidden ${media.bannerImage ? '' : 'border-b-2 border-ground'}`}
      >
        {media.bannerImage ? (
          <img src={media.bannerImage} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <OneInk cover={cover} paper={paper} position="50% 40%" className="absolute inset-0" />
        )}
      </div>

      <div className="grid grid-cols-1 content-center gap-4 ps-(--edge-start) pe-(--edge-end) pt-5 pb-7 md:ps-8 md:py-4 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-center lg:gap-8 xl:grid-cols-[minmax(0,1fr)_22rem] min-[106.25rem]:grid-cols-[minmax(0,1fr)_34rem] min-[106.25rem]:items-end min-[106.25rem]:gap-16 min-[106.25rem]:py-10 min-[106.25rem]:ps-12">
        <div className="@container min-w-0 lg:self-center">
          <h3
            id={headingId}
            className="title text-balance wrap-break-word [--title-h:12rem] [--title-max:5rem] [--title-w:100cqw] md:[--title-h:max(8rem,calc(19vw-3rem))] md:[--title-max:clamp(4rem,10.4vw,17rem)]"
            style={{ fontSize: titleSize(title) }}
          >
            {title}
          </h3>
        </div>
        <div className="min-w-0">
          <p className="text-xl leading-snug font-semibold min-[106.25rem]:text-[1.75rem]">
            {leadReason(reasons, genreLabels).map((part, index) =>
              part.strong ? (
                <strong key={index} className="font-extrabold underline underline-offset-4">
                  {part.text}
                </strong>
              ) : (
                part.text
              ),
            )}
          </p>
          <dl className="mt-4 md:hidden min-[106.25rem]:block">
            {facts.map(([name, value]) => (
              <div key={name} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-2 border-t border-ground py-1.5">
                <dt>{name}</dt>
                <dd className="font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-1.5 text-sm font-semibold max-md:hidden min-[106.25rem]:hidden">{summary}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onSelect(media)}
              className={buttonClass('ink', 'md', 'focus-visible:outline-ground min-[106.25rem]:h-14 min-[106.25rem]:px-7')}
            >
              Ver detalles
            </button>
            <Link
              to={`/browse/search?q=${encodeURIComponent(altTitles[0] ?? title)}`}
              state={{ altTitles }}
              className={buttonClass(
                'ink',
                'md',
                'border-2 border-ground bg-transparent! text-ground! hover:bg-ground! hover:text-fg! focus-visible:outline-ground min-[106.25rem]:h-14 min-[106.25rem]:px-7',
              )}
            >
              Buscar
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

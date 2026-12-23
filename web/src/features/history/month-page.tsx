import { keepPreviousData, queryOptions, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/icon';
import { TEXT_LINK, iconButtonClass } from '../../components/styles';
import { ReadingsBetweenDocument } from '../../graphql/generated/graphql';
import { isLight, useCoverTone } from '../../lib/cover-tone';
import { execute } from '../../lib/graphql-client';
import { coverOf } from '../../lib/own-cover';
import { queryKeys } from '../../lib/query-keys';
import { TITLE_LINE_HEIGHT, titleSize } from '../../lib/title-size';
import { useMangaArtState } from '../home/manga-art';
import type { LibraryManga } from '../library/library-utils';
import {
  type MonthCell,
  type MonthRef,
  type ReadManga,
  dayText,
  monthRange,
  readingMonth,
  shiftMonth,
} from './reading-month';

const readingsQueryOptions = (ref: MonthRef, enabled = true) =>
  queryOptions({
    queryKey: queryKeys.readingMonth(`${ref.year}-${ref.month}`),
    queryFn: async ({ signal }) => {
      const { from, to } = monthRange(ref);
      return (await execute(ReadingsBetweenDocument, { from: String(from), to: String(to) }, { signal })).chapters.nodes;
    },
    enabled,
  });

const monthName = new Intl.DateTimeFormat('es-ES', { month: 'long' });
const dayName = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric' });

/** The part of the cover each new panel of the same manga shows. */
const FOCUS = ['50% 24%', '50% 62%', '50% 6%', '50% 88%'] as const;

/** How each new wide panel of the same manga frames the banner. */
const FRAMES = [
  { scale: 1, origin: '50% 20%' },
  { scale: 1.35, origin: '5% 50%' },
  { scale: 1.35, origin: '95% 50%' },
  { scale: 1.7, origin: '50% 65%' },
] as const;

type Panel = Extract<MonthCell, { kind: 'panel' }>;

/** The month drawn with what was read each day. Nothing until there is something to draw. */
export function MonthPage({ library }: { library: readonly LibraryManga[] }) {
  const [today] = useState(() => new Date());
  const thisMonth = useMemo(() => ({ year: today.getFullYear(), month: today.getMonth() }), [today]);
  const [chosen, setChosen] = useState<MonthRef | null>(null);
  const [active, setActive] = useState<{ panel: Panel; index: number } | null>(null);

  // In the first days of a month, the last one is still the interesting one.
  const now = useQuery(readingsQueryOptions(thisMonth));
  const ref = chosen ?? (now.data?.length === 0 ? shiftMonth(thisMonth, -1) : thisMonth);
  const readings = useQuery({ ...readingsQueryOptions(ref, now.isSuccess), placeholderData: keepPreviousData });
  const month = useMemo(
    () => (readings.data ? readingMonth(readings.isPlaceholderData ? [] : readings.data, ref, today) : null),
    [readings.data, readings.isPlaceholderData, ref, today],
  );
  const byId = useMemo(() => new Map(library.map((manga) => [manga.id, manga])), [library]);

  if (!month || (month.chapters === 0 && chosen === null)) return null;

  const go = (by: number) => {
    setChosen(shiftMonth(ref, by));
    setActive(null);
  };
  const isLast = ref.year === thisMonth.year && ref.month === thisMonth.month;
  const name = monthName.format(new Date(ref.year, ref.month, 1));
  const title = `${name.charAt(0).toUpperCase()}${name.slice(1)}${ref.year === thisMonth.year ? '' : ` ${ref.year}`}`;
  const lastPanel = month.cells.findLast((cell): cell is Panel => cell.kind === 'panel');
  const shown = active ?? (lastPanel ? { panel: lastPanel, index: lastPanel.days.length - 1 } : null);
  const shownDay = shown?.panel.days[shown.index];
  const summaryFits = month.rest >= 4;

  const summary = month.chapters > 0 && (
    <div
      className={`flex items-center gap-3 px-3.5 sm:gap-8 sm:px-8 ${summaryFits ? '' : 'col-span-full py-3'}`}
      style={summaryFits ? { gridColumn: `span ${month.rest}` } : undefined}
    >
      <span className="title text-[5.5rem] sm:text-[clamp(6rem,14.5vw,14rem)]">{month.chapters}</span>
      <p className="max-w-80 text-[0.8125rem] leading-snug font-semibold sm:text-lg">
        {month.chapters === 1 ? 'capítulo' : 'capítulos'} en {month.days} {month.days === 1 ? 'día' : 'días'}
        {month.top && month.top.chapters < month.chapters && `, ${month.top.chapters} de ${month.top.manga.title}`}.
      </p>
    </div>
  );

  return (
    <section aria-labelledby="month-title">
      <div className="mb-7 flex items-end justify-between gap-4 sm:mb-11">
        <h2 id="month-title" className="title text-[5rem] sm:text-[7rem]">
          {title}
        </h2>
        <div className="flex">
          <button type="button" aria-label="Mes anterior" onClick={() => go(-1)} className={iconButtonClass()}>
            <Icon name="left" />
          </button>
          <button
            type="button"
            aria-label="Mes siguiente"
            disabled={isLast}
            onClick={() => go(1)}
            className={iconButtonClass()}
          >
            <Icon name="right" />
          </button>
        </div>
      </div>

      <div
        className="-ms-(--edge-start) -me-(--edge-end) grid auto-rows-[5.75rem] grid-cols-7 gap-1 sm:auto-rows-[clamp(7rem,13.6vw,16rem)] sm:gap-1.75"
        aria-busy={readings.isPlaceholderData}
      >
        {month.cells.map((cell, index) =>
          cell.kind === 'blank' ? (
            <div key="blank" className="bg-surface" style={{ gridColumn: `span ${cell.span}` }} />
          ) : cell.kind === 'quiet' ? (
            <div key={cell.day} className="relative bg-surface">
              <DayNumber tone="quiet">{cell.day}</DayNumber>
            </div>
          ) : (
            <MonthPanel
              key={`${cell.day}-${cell.manga.id}-${index}`}
              panel={cell}
              manga={byId.get(cell.manga.id)}
              active={shown?.panel === cell ? shown.index : null}
              onActivate={(at) => setActive({ panel: cell, index: at })}
              labelOf={(day) => dayName.format(new Date(ref.year, ref.month, day))}
            />
          ),
        )}
        {summaryFits && summary}
        {!summaryFits && summary && month.rest > 0 && <div style={{ gridColumn: `span ${month.rest}` }} />}
        {!summaryFits && summary}
      </div>

      <div className="mt-5 flex flex-wrap items-baseline gap-x-5 gap-y-1">
        {shown && shownDay && (
          <>
            <Link to={`/manga/${shown.panel.manga.id}`} className="text-lg font-bold hover:text-obi">
              {shown.panel.manga.title}
            </Link>
            <span className="font-medium text-soft">
              {dayName.format(new Date(ref.year, ref.month, shown.panel.day + shown.index))}, {dayText(shownDay)}
            </span>
          </>
        )}
        <Link to="/history" className={`ml-auto ${TEXT_LINK}`}>
          Todo el historial
        </Link>
      </div>
    </section>
  );
}

function MonthPanel({
  panel,
  manga,
  active,
  onActivate,
  labelOf,
}: {
  panel: Panel;
  /** Undefined when it is no longer in the library. */
  manga: LibraryManga | undefined;
  /** Position of the highlighted day, if it is one of these. */
  active: number | null;
  onActivate: (index: number) => void;
  labelOf: (day: number) => string;
}) {
  const span = panel.days.length;
  const wide = span > 1;
  // Only for wide panels: AniList allows few requests per minute.
  const { art, settled } = useMangaArtState(wide && manga ? manga : NO_MANGA);
  const banner = art?.bannerImage;
  const cover = coverOf(panel.manga);
  const frame = FRAMES[panel.repeat % FRAMES.length];
  const focus = FOCUS[panel.repeat % FOCUS.length];
  const slot = (index: number) => ({ left: `${(index / span) * 100}%`, width: `${100 / span}%` });
  return (
    <div className="relative overflow-hidden bg-raised" style={{ gridColumn: `span ${span}` }}>
      {!wide && cover && (
        <img
          src={cover}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover"
          style={{ objectPosition: focus }}
        />
      )}
      {wide && banner && (
        <img
          src={banner}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover"
          style={{ objectPosition: '45% 20%', scale: frame?.scale, transformOrigin: frame?.origin }}
        />
      )}
      {wide && !banner && settled && <SpinePanel manga={panel.manga} span={span} focus={focus} />}
      {panel.days.map((day, index) => (
        <button
          key={index}
          type="button"
          aria-label={`${labelOf(panel.day + index)}: ${panel.manga.title}, ${dayText(day)}`}
          aria-pressed={active === index}
          onPointerEnter={() => onActivate(index)}
          onFocus={() => onActivate(index)}
          onClick={() => onActivate(index)}
          className="absolute inset-y-0 -outline-offset-4"
          style={slot(index)}
        >
          <DayNumber tone={active === index ? 'active' : 'read'}>{panel.day + index}</DayNumber>
        </button>
      ))}
    </div>
  );
}

/**
 * Several days without a banner: the cover once, and its title on the colour of its spine.
 * Stretched to the whole panel, a cover would be unrecognisable.
 */
function SpinePanel({ manga, span, focus }: { manga: ReadManga; span: number; focus: string | undefined }) {
  const cover = coverOf(manga);
  const tone = useCoverTone(cover);
  return (
    <div
      aria-hidden="true"
      className="flex h-full"
      style={tone ? { backgroundColor: tone, color: isLight(tone) ? '#0b0b0b' : '#fff' } : undefined}
    >
      <div className="h-full flex-none" style={{ width: `${100 / span}%` }}>
        {cover && (
          <img
            src={cover}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover"
            style={{ objectPosition: focus }}
          />
        )}
      </div>
      <div className="@container-size min-w-0 flex-1">
        {/* Above the day numbers. */}
        <span
          className="title block px-1.5 pt-1.5 text-balance [--title-h:calc(100cqh-2.75rem)] [--title-max:3.5rem] [--title-w:calc(100cqw-0.75rem)] sm:px-3.5 sm:pt-3.5 sm:[--title-h:calc(100cqh-5.25rem)] sm:[--title-max:7rem] sm:[--title-w:calc(100cqw-1.75rem)]"
          style={{ fontSize: titleSize(manga.title), lineHeight: TITLE_LINE_HEIGHT }}
        >
          {manga.title}
        </span>
      </div>
    </div>
  );
}

const NO_MANGA = { id: -1, title: '', meta: [] };

const DAY_TONES = { read: 'bg-ground text-fg', active: 'bg-obi text-ground', quiet: 'text-white/30' } as const;

function DayNumber({ tone, children }: { tone: keyof typeof DAY_TONES; children: number }) {
  return (
    <span
      className={`title absolute bottom-0 left-0 px-1.25 pt-1.5 pb-1 text-[1.625rem] leading-[0.78] sm:px-2.5 sm:pt-2.25 sm:pb-2 sm:text-[3.125rem] ${DAY_TONES[tone]}`}
    >
      {children}
    </span>
  );
}

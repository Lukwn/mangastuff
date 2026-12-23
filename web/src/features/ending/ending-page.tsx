import { useQuery } from '@tanstack/react-query';
import { Fragment, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { EmptyState, LoadingText } from '../../components/feedback';
import { TEXT_LINK, buttonClass } from '../../components/styles';
import type { ChapterListItemFragment, MangaDetailFragment } from '../../graphql/generated/graphql';
import type { Clip } from '../clips/clips-api';
import { Wall } from '../clips/wall';
import { localesOf } from '../covers/volume-queries';
import { mangaChaptersQueryOptions, mangaQueryOptions } from '../manga/manga-queries';
import { justReadFromState } from '../reader/reader-location';
import { EndingOpening } from './ending-opening';
import { NextUp } from './next-up';
import { endingSentence, isSeriesFinished, readCount, readingSpan, volumeReadings } from './series-ending';
import { useEndingData } from './use-ending-data';
import { VolumeFrieze } from './volume-frieze';

/** Clippings on the wall; with more, they are taken evenly along the series. */
const MAX_CLIPS = 24;
/** Longer pieces of the sentence may break: on a phone they would not fit in a line. */
const MAX_UNBROKEN = 18;
const HEADING = 'title mb-6.5 text-[clamp(3.5rem,9vw,7rem)]';

/** Where each visit was left, for coming back to it from the cover picker. */
const scrollPositions = new Map<string, number>();

export function EndingPage() {
  const mangaId = Number(useParams().mangaId);
  const valid = Number.isInteger(mangaId);
  const location = useLocation();
  const navigate = useNavigate();
  const justRead = justReadFromState(location.state);
  const manga = useQuery({ ...mangaQueryOptions(mangaId), enabled: valid });
  const chapters = useQuery({ ...mangaChaptersQueryOptions(mangaId), enabled: valid });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // An open dialog takes its own Escape.
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) void navigate(`/manga/${mangaId}`);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate, mangaId]);

  // Outside the app layout there is nothing that restores the scroll.
  useLayoutEffect(() => {
    const top = scrollPositions.get(location.key) ?? 0;
    // Once what measures itself (the wall) has its height.
    const frame = requestAnimationFrame(() => window.scrollTo(0, top));
    window.scrollTo(0, top);
    return () => {
      cancelAnimationFrame(frame);
      scrollPositions.set(location.key, window.scrollY);
    };
  }, [location.key]);

  const error = manga.error ?? chapters.error;
  if (!valid || (error && (!manga.data || !chapters.data))) {
    return (
      <main className="min-h-dvh">
        <EmptyState icon="alert" title="No se pudo cargar el manga" detail={error?.message}>
          <button
            type="button"
            onClick={() => {
              void manga.refetch();
              void chapters.refetch();
            }}
            className={buttonClass('primary')}
          >
            Reintentar
          </button>
          <Link to="/library" className={buttonClass()}>
            Volver a la biblioteca
          </Link>
        </EmptyState>
      </main>
    );
  }
  if (!manga.data || !chapters.data) {
    return (
      <main className="flex min-h-dvh items-center justify-center">
        <LoadingText>Cargando…</LoadingText>
      </main>
    );
  }
  if (!isSeriesFinished(manga.data, chapters.data, justRead)) {
    return <Navigate to={`/manga/${mangaId}`} replace />;
  }
  return <Ending key={mangaId} manga={manga.data} chapters={chapters.data} justRead={justRead} />;
}

function Ending({
  manga,
  chapters,
  justRead,
}: {
  manga: MangaDetailFragment;
  chapters: readonly ChapterListItemFragment[];
  justRead: number | undefined;
}) {
  const navigate = useNavigate();
  const [now] = useState(() => new Date());
  const { volumes, clips, next } = useEndingData(manga);

  const sentence = useMemo(
    () => endingSentence(readCount(chapters, justRead), readingSpan(chapters, justRead, now), now),
    [chapters, justRead, now],
  );

  const locale = localesOf(volumes.volumes)[0];
  const covered = useMemo(() => volumes.volumes.filter((volume) => volume.covers.length > 0), [volumes.volumes]);
  const inLocale = covered.filter((volume) => volume.covers.some((cover) => cover.locale === locale)).length;
  const { readings, fastest } = useMemo(
    () => volumeReadings(covered, chapters, justRead, now),
    [covered, chapters, justRead, now],
  );

  const cuts = useMemo(() => inReadingOrder(clips.data ?? [], chapters), [clips.data, chapters]);
  const wall = useMemo(() => evenly(cuts, MAX_CLIPS), [cuts]);

  // Each section waits for those above it, so that none pushes away what is being looked at.
  const volumesSettled = !volumes.loading;
  const clipsSettled = volumesSettled && !clips.isPending;

  const first = chapters.reduce<ChapterListItemFragment | null>(
    (lowest, chapter) => (lowest === null || chapter.sourceOrder < lowest.sourceOrder ? chapter : lowest),
    null,
  );

  return (
    <main className="ps-(--edge-start) pe-(--edge-end) pb-[env(safe-area-inset-bottom)]">
      <div className="bleed px-0!">
        <EndingOpening manga={manga} volumes={volumes.volumes} loading={volumes.loading} />
      </div>

      <p className="title pt-19 pb-21 text-[clamp(2.75rem,8.6vw,6.5rem)] leading-[0.92] text-balance text-fg/42">
        {sentence.map((piece, index) => (
          <Fragment key={index}>
            {piece.strong ? (
              <b className={`text-fg ${piece.text.length <= MAX_UNBROKEN ? 'whitespace-nowrap' : ''}`}>{piece.text}</b>
            ) : (
              piece.text
            )}
          </Fragment>
        ))}
      </p>

      {locale && inLocale >= 2 && (
        <section aria-labelledby="ending-volumes">
          <h2 id="ending-volumes" className={HEADING}>
            De tomo en tomo
          </h2>
          <VolumeFrieze volumes={covered} readings={readings} initial={fastest} locale={locale} />
        </section>
      )}

      {volumesSettled && wall.length > 0 && (
        <section aria-labelledby="ending-clips" className="pt-23">
          <div className="mb-6.5 flex flex-wrap items-end justify-between gap-x-5 gap-y-2">
            <h2 id="ending-clips" className="title text-[clamp(3.5rem,9vw,7rem)]">
              Lo que recortaste
            </h2>
            {cuts.length > wall.length && (
              <Link to="/clips" className={`text-sm ${TEXT_LINK}`}>
                Ver los {cuts.length} recortes
              </Link>
            )}
          </div>
          <Wall
            clips={wall}
            onOpen={(clip) => void navigate(`/manga/${manga.id}/portada?recorte=${clip.id}`)}
            name={(clip) => `${clip.chapterName}, página ${clip.page + 1}. Usar de portada`}
            label={() => <span className="block pb-1 text-[0.8125rem] font-semibold">Usar de portada</span>}
          />
        </section>
      )}

      {clipsSettled && next.big && <NextUp big={next.big} rest={next.rest} />}

      <footer className="flex flex-wrap gap-x-7 gap-y-3.5 pt-8.5 pb-12 text-sm">
        {manga.inLibrary && (
          <Link to={`/manga/${manga.id}/portada`} className={TEXT_LINK}>
            Cambiar la portada
          </Link>
        )}
        {first && (
          <Link to={`/manga/${manga.id}/chapter/${first.id}`} className={TEXT_LINK}>
            Releer desde el principio
          </Link>
        )}
        <Link to={`/manga/${manga.id}`} className={TEXT_LINK}>
          Volver a la ficha
        </Link>
      </footer>
    </main>
  );
}

// Android has inReadingOrder and evenly in ui/ending/SeriesEnding.kt: change both together.
/** By chapter and page. */
function inReadingOrder(clips: readonly Clip[], chapters: readonly ChapterListItemFragment[]): Clip[] {
  const order = new Map(chapters.map((chapter) => [chapter.id, chapter.sourceOrder]));
  const of = (clip: Clip) => order.get(clip.chapterId) ?? Number.MAX_SAFE_INTEGER;
  return [...clips].sort((a, b) => of(a) - of(b) || a.page - b.page);
}

function evenly<T>(items: readonly T[], max: number): readonly T[] {
  if (items.length <= max) return items;
  return Array.from({ length: max }, (_, index) => items[Math.round((index * (items.length - 1)) / (max - 1))]!);
}

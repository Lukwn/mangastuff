import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { TEXT_LINK } from '../../components/styles';
import type { MangaDetailFragment } from '../../graphql/generated/graphql';
import { useSharpestCover } from '../../lib/sharpest-cover';
import type { Volume } from '../covers/covers-api';
import { localesOf } from '../covers/volume-queries';
import { useMangaArt } from '../home/manga-art';

/** How long the art waits for the volume covers before settling for the manga's own. */
const ART_WAIT_MS = 1500;

/** Cover of the last volume, in the most complete locale if it has it. */
function lastCover(volumes: readonly Volume[]): string | null {
  const locale = localesOf(volumes)[0];
  const last = volumes.filter((volume) => volume.covers.length > 0).at(-1);
  const cover = last?.covers.find((item) => item.locale === locale) ?? last?.covers[0];
  return cover?.imageUrl ?? null;
}

export function EndingOpening({
  manga,
  volumes,
  loading,
}: {
  manga: MangaDetailFragment;
  volumes: readonly Volume[];
  loading: boolean;
}) {
  const art = useMangaArt(manga);
  const cover = useSharpestCover(manga, art?.coverImage.extraLarge);
  // Undefined while waiting; decided once, so that a picture is never swapped for another.
  const [volumeArt, setVolumeArt] = useState<string | null | undefined>(() =>
    loading ? undefined : lastCover(volumes),
  );
  const [timedOut, setTimedOut] = useState(false);
  if (volumeArt === undefined && (!loading || timedOut)) setVolumeArt(lastCover(volumes));
  useEffect(() => {
    const id = window.setTimeout(() => setTimedOut(true), ART_WAIT_MS);
    return () => window.clearTimeout(id);
  }, []);

  const src = volumeArt === undefined ? undefined : (volumeArt ?? cover.src);
  const rise = 'motion-safe:animate-rise';

  return (
    <section className="relative h-svh min-h-[35rem] overflow-hidden">
      <div className="absolute inset-x-0 top-0 bottom-[30%] sm:bottom-0 sm:left-auto sm:w-[52%]">
        {src && (
          <img
            src={src}
            alt={`Portada de ${manga.title}`}
            onError={() => (volumeArt ? setVolumeArt(null) : cover.onError())}
            className="h-full w-full object-cover object-[50%_18%] motion-safe:animate-reveal"
          />
        )}
      </div>
      <div className="absolute inset-x-0 bottom-0 ps-(--edge-start) pe-(--edge-end) pb-6.5 sm:right-auto sm:w-4/5 sm:pb-9">
        <h1
          className={`title -ms-(--edge-start) table bg-ground ps-(--edge-start) pe-[0.1em] pt-[0.07em] text-[min(62vw,max(42svh,14.7rem))] leading-[0.74] tracking-[-0.03em] sm:text-[min(57vw,max(86svh,30.1rem))] ${rise}`}
        >
          Fin
        </h1>
        <p
          className={`mt-6.5 max-w-[30em] text-[1.0625rem] text-soft sm:max-w-[min(22em,calc(48vw-var(--edge-start)-1.5rem))] ${rise}`}
        >
          Has terminado <b className="font-bold text-fg">{manga.title}</b>
          {manga.author ? `, de ${manga.author}` : ''}.
        </p>
        <div className={`mt-4.5 ${rise}`}>
          <Link to={`/manga/${manga.id}`} className={`text-sm ${TEXT_LINK}`}>
            Volver a la ficha
          </Link>
        </div>
      </div>
    </section>
  );
}

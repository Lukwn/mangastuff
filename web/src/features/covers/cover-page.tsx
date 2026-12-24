import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { EmptyState, ErrorText, LoadingText, Spinner } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { buttonClass, iconButtonClass } from '../../components/styles';
import type { MangaDetailFragment } from '../../graphql/generated/graphql';
import { coverOf, ownCoverId } from '../../lib/own-cover';
import { clipsQueryOptions } from '../clips/clips-queries';
import { libraryMangasQueryOptions } from '../library/library-queries';
import { chapterNumber } from '../manga/chapter-label';
import { mangaQueryOptions } from '../manga/manga-queries';
import { CoverOptions, type CoverTabId } from './cover-options';
import { CoverPreview } from './cover-preview';
import { type CoverSource, clipSource } from './cover-source';
import { CENTRED, type Framing, exportSize, sourceRect } from './framing';
import { useSetCover } from './use-set-cover';
import { useVolumes } from './volume-queries';

/** `?recorte=<id>` opens with that clipping chosen. */
const CLIP_PARAM = 'recorte';

async function loadImage(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

function frameCanvas(image: HTMLImageElement, framing: Framing): HTMLCanvasElement {
  const size = { width: image.naturalWidth, height: image.naturalHeight };
  const rect = sourceRect(size, framing);
  const canvas = document.createElement('canvas');
  Object.assign(canvas, exportSize(size, framing));
  const context = canvas.getContext('2d');
  if (context) {
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, rect.x, rect.y, rect.width, rect.height, 0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

/**
 * The picture of a source as it arrives: the preview first, then the full one, which is also what
 * gets saved. Null until something has loaded.
 */
function useCoverImage(source: CoverSource | null) {
  const [shown, setShown] = useState<{ key: string; image: HTMLImageElement; full: Promise<HTMLImageElement> } | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { key, preview, full } = source ?? {};

  useEffect(() => {
    if (!key || !preview || !full) return;
    let alive = true;
    let complete = false;
    const whole = loadImage(full);
    const show = (image: HTMLImageElement) => alive && setShown({ key, image, full: whole });
    whole.then(
      (image) => {
        complete = true;
        if (alive) setFailedKey(null);
        show(image);
      },
      () => alive && setFailedKey(key),
    );
    if (preview !== full) {
      // Only a head start: failing, the full one is still coming.
      loadImage(preview).then(
        (image) => !complete && show(image),
        () => undefined,
      );
    }
    return () => {
      alive = false;
    };
  }, [key, preview, full, attempt]);

  const retry = () => {
    setFailedKey(null);
    setAttempt((value) => value + 1);
  };
  return { shown, failed: key !== undefined && failedKey === key, retry };
}

export function CoverPage() {
  const mangaId = Number(useParams().mangaId);
  const manga = useQuery({ ...mangaQueryOptions(mangaId), enabled: Number.isInteger(mangaId) });
  const location = useLocation();
  const navigate = useNavigate();

  const close = useCallback(() => {
    if (location.key !== 'default') void navigate(-1);
    else void navigate(`/manga/${mangaId}`, { replace: true });
  }, [location.key, navigate, mangaId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [close]);

  // Outside the app layout there is nothing that restores the scroll.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <main className="relative min-h-dvh ps-(--edge-start) pe-(--edge-end) pt-[calc(1.125rem+env(safe-area-inset-top))] pb-[calc(4rem+env(safe-area-inset-bottom))] sm:pt-[calc(1.875rem+env(safe-area-inset-top))]">
      <button
        type="button"
        onClick={close}
        aria-label="Cerrar"
        className={iconButtonClass('ghost', 'absolute top-[env(safe-area-inset-top)] right-0 z-10 size-14')}
      >
        <Icon name="close" className="size-6" />
      </button>
      <h1 className="title mb-6 text-[4rem] sm:text-[5.5rem]">Portada</h1>
      {manga.data ? (
        <CoverPicker key={mangaId} manga={manga.data} onDone={close} />
      ) : manga.isError || !Number.isInteger(mangaId) ? (
        <div className="mx-auto w-full max-w-2xl">
          <EmptyState title="No se pudo cargar el manga" detail={manga.error?.message}>
            <button type="button" onClick={() => void manga.refetch()} className={buttonClass('primary')}>
              Reintentar
            </button>
          </EmptyState>
        </div>
      ) : (
        <LoadingText>Cargando…</LoadingText>
      )}
    </main>
  );
}

function CoverPicker({ manga, onDone }: { manga: MangaDetailFragment; onDone: () => void }) {
  const [params] = useSearchParams();
  const clipId = params.get(CLIP_PARAM);
  const [picked, setPicked] = useState<CoverSource | null>(null);
  const [userTab, setUserTab] = useState<CoverTabId | null>(null);
  const [framing, setFraming] = useState(CENTRED);
  const save = useSetCover(manga.id);
  const volumes = useVolumes(manga, true);
  const clips = useQuery({
    ...clipsQueryOptions(),
    select: (all) => all.filter((clip) => clip.mangaId === manga.id),
  });
  // As on the shelf, so that the spine says the same.
  const library = useQuery(libraryMangasQueryOptions());
  const latest = library.data?.find((item) => item.id === manga.id)?.latestUploadedChapter?.chapterNumber;

  const preselected = clips.data?.find((clip) => clip.id === clipId);
  const choice = picked ?? (preselected ? clipSource(preselected) : null);
  const current = coverOf(manga);
  const { shown, failed, retry } = useCoverImage(
    choice ?? (current ? { key: 'current', preview: current, full: current } : null),
  );
  const ready = choice !== null && shown?.key === choice.key;
  const hasOwnCover = ownCoverId(manga.meta) !== '';

  const noVolumes = !volumes.loading && !volumes.failed && volumes.volumes.length === 0;
  const tab = userTab ?? (clipId || (noVolumes && clips.data?.length) ? 'clips' : 'volumes');

  const choose = (source: CoverSource) => {
    if (source.key === choice?.key) {
      if (failed) retry();
      return;
    }
    setPicked(source);
    setFraming(CENTRED);
    save.reset();
  };
  const store = (draw: (() => Promise<HTMLCanvasElement>) | null) =>
    save.mutate({ draw, previous: ownCoverId(manga.meta) }, { onSuccess: onDone });
  const use = () => {
    if (!ready) return;
    const { image, full } = shown;
    store(async () => frameCanvas(await full.catch(() => image), framing));
  };

  return (
    <div className="grid grid-cols-1 items-start gap-6.5 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-x-8 lg:gap-x-18">
      <div className="min-w-0 sm:sticky sm:top-[calc(1.5rem+env(safe-area-inset-top))]">
        <CoverPreview
          image={shown?.image ?? null}
          framing={ready ? framing : CENTRED}
          onFraming={ready ? setFraming : null}
          title={manga.title}
          total={chapterNumber({ chapterNumber: latest ?? -1 })}
        />
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!ready || save.isPending}
            onClick={use}
            className={buttonClass('primary', 'lg', 'max-sm:px-5')}
          >
            {save.isPending && <Spinner />}
            Usar esta portada
          </button>
          {hasOwnCover && (
            <button
              type="button"
              disabled={save.isPending}
              onClick={() => store(null)}
              className={buttonClass('secondary', 'lg', 'max-sm:px-5')}
            >
              La original
            </button>
          )}
        </div>
        <div className="mt-3 max-w-[20.625rem]">
          {failed && <ErrorText>No se pudo cargar la imagen.</ErrorText>}
          {save.isError && <ErrorText>No se pudo guardar la portada: {save.error.message}</ErrorText>}
        </div>
      </div>
      <CoverOptions
        tab={tab}
        onTab={setUserTab}
        volumes={volumes}
        clips={clips}
        selected={choice?.key}
        onChoose={choose}
      />
    </div>
  );
}

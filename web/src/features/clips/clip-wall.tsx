import type { UseQueryResult } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { EmptyState, ErrorBanner, LoadingText } from '../../components/feedback';
import { buttonClass, chipClass } from '../../components/styles';
import type { ReaderLocationState } from '../reader/reader-location';
import { ClipNotice, NOTICE_ACTION_CLASS, NOTICE_MS } from './clip-notice';
import { ClipViewer } from './clip-viewer';
import type { Clip } from './clips-api';
import { useRemoveClip, useRestoreClip } from './clips-queries';
import { layoutWall } from './wall-layout';

const ENTRANCE_MS = 1000;
const ENTRANCE_STEP_MS = 28;
const ENTRANCE_MAX_DELAY_MS = 420;

/** The clippings pasted on a wall, filtered by manga. */
export function ClipWall({ query }: { query: UseQueryResult<Clip[]> }) {
  const navigate = useNavigate();
  const remove = useRemoveClip();
  const restore = useRestoreClip();
  const [filter, setFilter] = useState<number | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [removed, setRemoved] = useState<Clip | null>(null);
  const [restoredId, setRestoredId] = useState<string | null>(null);

  useEffect(() => {
    if (!removed) return;
    const id = window.setTimeout(() => setRemoved(null), NOTICE_MS);
    return () => window.clearTimeout(id);
  }, [removed]);

  const clips = useMemo(() => query.data ?? [], [query.data]);
  const mangas = useMemo(() => {
    const byId = new Map<number, { id: number; title: string; count: number }>();
    for (const clip of clips) {
      const manga = byId.get(clip.mangaId) ?? { id: clip.mangaId, title: clip.mangaTitle, count: 0 };
      manga.count++;
      byId.set(clip.mangaId, manga);
    }
    return [...byId.values()].sort((a, b) => b.count - a.count);
  }, [clips]);
  const activeFilter = mangas.length > 1 && mangas.some((manga) => manga.id === filter) ? filter : null;
  const shown = useMemo(
    () => (activeFilter === null ? clips : clips.filter((clip) => clip.mangaId === activeFilter)),
    [clips, activeFilter],
  );

  const takeDown = (clip: Clip) => {
    setOpenId(null);
    setRemoved(clip);
    remove.mutate(clip, { onError: () => setRemoved(null) });
  };
  const putBack = (clip: Clip) => {
    setRemoved(null);
    setRestoredId(clip.id);
    restore.mutate(clip);
  };
  const readFrom = (clip: Clip) => {
    const state: ReaderLocationState = { page: clip.page };
    void navigate(`/manga/${clip.mangaId}/chapter/${clip.chapterId}`, { state });
  };

  const failure = remove.error
    ? `No se pudo quitar el recorte: ${remove.error.message}`
    : restore.error
      ? `No se pudo recuperar el recorte: ${restore.error.message}`
      : null;

  return (
    <>
      {failure && <ErrorBanner>{failure}</ErrorBanner>}
      {query.isPending ? (
        <LoadingText>Cargando recortes…</LoadingText>
      ) : query.isError && clips.length === 0 ? (
        <EmptyState icon="alert" title="No se pudieron cargar los recortes" detail={query.error.message}>
          <button type="button" onClick={() => void query.refetch()} className={buttonClass()}>
            Reintentar
          </button>
        </EmptyState>
      ) : clips.length === 0 ? (
        <EmptyState
          icon="cut"
          title="Aún no hay recortes"
          detail="Mientras lees, mantén pulsada una viñeta para recortarla."
        />
      ) : (
        <>
          {mangas.length > 1 && (
            <div className="bleed no-scrollbar mb-4 flex gap-3.5 overflow-x-auto">
              <button type="button" aria-pressed={activeFilter === null} onClick={() => setFilter(null)} className={chipClass(activeFilter === null)}>
                Todos
              </button>
              {mangas.map((manga) => (
                <button
                  key={manga.id}
                  type="button"
                  aria-pressed={activeFilter === manga.id}
                  onClick={() => setFilter(manga.id)}
                  className={chipClass(activeFilter === manga.id)}
                >
                  {manga.title}
                  <span className="text-xs text-faint">{manga.count}</span>
                </button>
              ))}
            </div>
          )}
          <Wall clips={shown} restoredId={restoredId} onOpen={(clip) => setOpenId(clip.id)} />
        </>
      )}

      {openId !== null && (
        <ClipViewer
          clips={shown}
          id={openId}
          onShow={setOpenId}
          onClose={() => setOpenId(null)}
          onRead={readFrom}
          onRemove={takeDown}
        />
      )}
      {removed && (
        <ClipNotice text="Recorte quitado">
          <button type="button" onClick={() => putBack(removed)} className={NOTICE_ACTION_CLASS}>
            Deshacer
          </button>
        </ClipNotice>
      )}
    </>
  );
}

function Wall({
  clips,
  restoredId,
  onOpen,
}: {
  clips: readonly Clip[];
  restoredId: string | null;
  onOpen: (clip: Clip) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  // Measured before the first paint, so that nothing moves once it is on screen.
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    setWidth(element.clientWidth);
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const [entering, setEntering] = useState(true);
  useEffect(() => {
    const id = window.setTimeout(() => setEntering(false), ENTRANCE_MS);
    return () => window.clearTimeout(id);
  }, []);

  const { boxes, height } = useMemo(
    () => layoutWall(clips.map((clip) => ({ clip, ratio: clip.width / clip.height })), width),
    [clips, width],
  );

  return (
    <div ref={ref} className="relative -ms-(--edge-start) -me-(--edge-end)" style={{ height }}>
      {boxes.map(({ item: { clip }, ...box }, index) => (
        <button
          key={clip.id}
          type="button"
          onClick={() => onOpen(clip)}
          aria-label={`${clip.mangaTitle}, ${clip.chapterName}, página ${clip.page + 1}`}
          className={`group absolute overflow-hidden bg-solid text-left transition-[opacity,translate,scale] duration-500 ease-out ${
            entering ? 'starting:translate-y-3.5 starting:opacity-0' : ''
          } ${clip.id === restoredId ? 'starting:scale-[1.18] starting:opacity-0' : ''}`}
          style={{
            left: box.x,
            top: box.y,
            width: box.width,
            height: box.height,
            transitionDelay: entering ? `${Math.min(index * ENTRANCE_STEP_MS, ENTRANCE_MAX_DELAY_MS)}ms` : undefined,
          }}
        >
          <img
            src={clip.imageUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="block h-full w-full object-cover transition-[scale] duration-500 ease-out group-hover:scale-[1.025]"
          />
          <span className="absolute bottom-0 left-0 block max-w-[92%] translate-y-[101%] bg-ground pt-2 pr-3.5 transition-[translate] duration-250 ease-out group-hover:translate-y-0 group-focus-visible:translate-y-0">
            <span className="title block truncate text-2xl">{clip.mangaTitle}</span>
            <span className="block truncate pt-0.5 pb-1 text-xs text-muted">
              {clip.chapterName}, página {clip.page + 1}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}

import { type PointerEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { buttonClass } from '../../../components/styles';
import type { Area } from '../../clips/clips-api';
import { insetCss } from '../paged/page-trim';
import { analysePanels } from './analyse-panels';
import { HANDLES, type Handle, type Point, clampPoint, contains, drawArea, moveArea, panelAt, resizeArea } from './clip-area';
import { type ReaderPageOnScreen, collectPages } from './collect-pages';
import { type Placement, type Rect, placePages, shownRect } from './stage-layout';

const ENTER_MS = 350;
const PANEL_STAGGER_MS = 35;
/** Pointer travel (px) that turns a click into a drag. */
const DRAG_THRESHOLD_PX = 6;
/** Smallest area that can be drawn, and resized to. */
const MIN_AREA_PX = 24;
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

const HANDLE_POSITION: Record<Handle, string> = {
  nw: 'top-0 left-0 cursor-nwse-resize',
  n: 'top-0 left-1/2 cursor-ns-resize',
  ne: 'top-0 left-full cursor-nesw-resize',
  e: 'top-1/2 left-full cursor-ew-resize',
  se: 'top-full left-full cursor-nwse-resize',
  s: 'top-full left-1/2 cursor-ns-resize',
  sw: 'top-full left-0 cursor-nesw-resize',
  w: 'top-1/2 left-0 cursor-ew-resize',
};

type StagePage = Placement<ReaderPageOnScreen>;

interface Selection {
  index: number;
  area: Area;
  kind: 'panel' | 'own' | 'whole';
  /** Chosen with a tap: it glides there. */
  snap: boolean;
}

export interface Cut {
  index: number;
  image: HTMLImageElement;
  area: Area;
  /** Where it is on screen. */
  rect: Rect;
}

interface Drag {
  pointer: number;
  page: StagePage;
  start: Point;
  from: Point;
  handle: Handle | null;
  /** The selection when the drag began, if it moves or resizes it. */
  origin: Area | null;
  moved: boolean;
}

const percent = ({ x, y, width, height }: Area) => ({
  left: `${x * 100}%`,
  top: `${y * 100}%`,
  width: `${width * 100}%`,
  height: `${height * 100}%`,
});

const fraction = (rect: Rect, x: number, y: number): Point => ({
  x: (x - rect.left) / rect.width,
  y: (y - rect.top) / rect.height,
});

/**
 * Cutting: its own black screen with copies of the pages that were visible, stepped back to
 * leave room for the bar. The reading view underneath is not touched.
 */
export function ClipOverlay({
  press,
  onClose,
  onSave,
}: {
  /** Where the long press was, to start with that panel chosen. */
  press: Point | null;
  onClose: () => void;
  onSave: (cut: Cut) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<StagePage[]>([]);
  const [panels, setPanels] = useState<ReadonlyMap<number, Area[]>>(() => new Map());
  const [selection, setSelection] = useState<Selection | null>(null);
  const [hover, setHover] = useState<Area | null>(null);
  const [coarse] = useState(() => window.matchMedia('(pointer: coarse)').matches);
  const drag = useRef<Drag | null>(null);
  const pressed = useRef<{ index: number; point: Point } | null>(null);
  const entered = useRef(false);

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  // Closing the dialog first gives the focus back to where it was.
  const close = useCallback(() => {
    dialogRef.current?.close();
    onCloseRef.current();
  }, []);

  const layOut = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const placed = placePages(collectPages(), stage.getBoundingClientRect(), viewport);
    if (placed.length === 0) return close();
    setPages(placed);
  }, [close]);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
      dialog.focus({ preventScroll: true });
    }
    if (press) {
      const page = collectPages().find((item) => {
        const { left, top, width, height } = shownRect(item);
        return contains({ x: left, y: top, width, height }, press);
      });
      if (page) pressed.current = { index: page.index, point: fraction(page.rect, press.x, press.y) };
    }
    layOut();
  }, [press, layOut]);

  // The copies start where the pages were and step back.
  useLayoutEffect(() => {
    if (entered.current || pages.length === 0) return;
    entered.current = true;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const { page, to } of pages) {
      const element = dialogRef.current?.querySelector(`[data-clip-page="${page.index}"]`);
      const from = page.rect;
      element?.animate?.(
        [
          { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})` },
          { transform: 'none' },
        ],
        { duration: ENTER_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
    }
  }, [pages]);

  // Analysed after the first paint: opening never waits for it.
  useEffect(() => {
    if (pages.length === 0) return;
    let timer: number | undefined;
    const frame = window.requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        const found = new Map<number, Area[]>();
        for (const { page, bounds } of pages) {
          try {
            found.set(page.index, analysePanels(page.image, bounds));
          } catch (error) {
            // Drawing the area by hand still works.
            console.warn('Could not look for panels', error);
          }
        }
        setPanels(found);
        const at = pressed.current;
        pressed.current = null;
        const stagePage = at && pages.find((item) => item.page.index === at.index);
        if (!at || !stagePage) return;
        const panel = panelAt(found.get(at.index) ?? [], at.point);
        setSelection(
          (current) =>
            current ?? { index: at.index, area: panel ?? stagePage.whole, kind: panel ? 'panel' : 'whole', snap: false },
        );
      });
    });
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [pages]);

  const selected = selection && pages.find((item) => item.page.index === selection.index);

  const save = useCallback(() => {
    if (!selection || !selected) return;
    const { area } = selection;
    const { to, page } = selected;
    dialogRef.current?.close();
    onSave({
      index: page.index,
      image: page.image,
      area,
      rect: {
        left: to.left + area.x * to.width,
        top: to.top + area.y * to.height,
        width: area.width * to.width,
        height: area.height * to.height,
      },
    });
  }, [selection, selected, onSave]);

  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  // The reader underneath gets no keys, wheel or touch scrolling while this is open.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Tab' || event.ctrlKey || event.metaKey || event.altKey) return;
      event.stopPropagation();
      const onButton = event.target instanceof HTMLElement && event.target.closest('button') !== null;
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      } else if (event.key === 'Enter' && !onButton) {
        event.preventDefault();
        saveRef.current();
      } else if (SCROLL_KEYS.has(event.key) && !(event.key === ' ' && onButton)) {
        event.preventDefault();
      }
    };
    const block = (event: Event) => event.preventDefault();
    const dialog = dialogRef.current;
    window.addEventListener('keydown', onKeyDown, true);
    dialog?.addEventListener('wheel', block, { passive: false });
    dialog?.addEventListener('touchmove', block, { passive: false });
    window.addEventListener('resize', layOut);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      dialog?.removeEventListener('wheel', block);
      dialog?.removeEventListener('touchmove', block);
      window.removeEventListener('resize', layOut);
    };
  }, [close, layOut]);

  // A button that goes away must not take the keyboard with it.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog?.open && !dialog.contains(document.activeElement)) dialog.focus({ preventScroll: true });
  }, [selection]);

  const pageAt = (x: number, y: number) =>
    pages.find(({ to, bounds }) => contains(bounds, fraction(to, x, y)));
  const minSize = ({ to }: StagePage) => ({ width: MIN_AREA_PX / to.width, height: MIN_AREA_PX / to.height });

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button !== 0 || drag.current) return;
    event.preventDefault();
    const target = event.target as HTMLElement;
    const handle = (target.closest<HTMLElement>('[data-handle]')?.dataset.handle ?? null) as Handle | null;
    const onSelection = target.closest('[data-selection]') !== null;
    const page = onSelection && selected ? selected : pageAt(event.clientX, event.clientY);
    if (!page) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setHover(null);
    drag.current = {
      pointer: event.pointerId,
      page,
      start: { x: event.clientX, y: event.clientY },
      from: fraction(page.to, event.clientX, event.clientY),
      handle,
      origin: onSelection ? (selection?.area ?? null) : null,
      moved: false,
    };
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current) {
      if (event.pointerType !== 'mouse' || selection) return;
      const page = pageAt(event.clientX, event.clientY);
      const under = page && panelAt(panels.get(page.page.index) ?? [], fraction(page.to, event.clientX, event.clientY));
      setHover(under ?? null);
      return;
    }
    if (event.pointerId !== current.pointer) return;
    const travelled = Math.hypot(event.clientX - current.start.x, event.clientY - current.start.y);
    if (!current.moved && travelled < DRAG_THRESHOLD_PX) return;
    current.moved = true;
    const { page, from, handle, origin } = current;
    const to = fraction(page.to, event.clientX, event.clientY);
    const area =
      origin && handle
        ? resizeArea(origin, handle, to, minSize(page), page.bounds)
        : origin
          ? moveArea(origin, to.x - from.x, to.y - from.y, page.bounds)
          : drawArea(from, to, minSize(page), page.bounds);
    setSelection({ index: page.page.index, area, kind: 'own', snap: false });
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (event.pointerId !== current?.pointer) return;
    drag.current = null;
    if (current.moved || current.handle) return;
    const { page, from, origin } = current;
    const panel = panelAt(panels.get(page.page.index) ?? [], clampPoint(from, page.bounds));
    // A tap inside the selection only picks a panel clearly smaller than it.
    if (panel && (!origin || panel.width * panel.height < origin.width * origin.height * 0.9)) {
      setSelection({ index: page.page.index, area: panel, kind: 'panel', snap: true });
    }
  };

  const chooseWhole = () => {
    const first = pages[0];
    if (first) setSelection({ index: first.page.index, area: first.whole, kind: 'whole', snap: true });
  };

  const strip = pages.some((page) => page.strip);
  const title = !selection
    ? `${coarse ? 'Toca' : 'Pulsa'} una viñeta, o dibuja tú el recorte`
    : selection.kind === 'whole'
      ? strip
        ? 'Lo que se ve'
        : 'La página entera'
      : selection.kind === 'panel'
        ? 'Viñeta ajustada'
        : 'Tu recorte';
  const detail = selection
    ? 'Mueve los bordes si quieres retocarlo'
    : `También: mantén pulsada una viñeta mientras lees${coarse ? '' : ', o la tecla R'}`;

  return (
    <dialog
      ref={dialogRef}
      tabIndex={-1}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      aria-label="Recortar"
      className="m-0 h-dvh max-h-none w-screen max-w-none touch-none overflow-hidden bg-black text-fg outline-none select-none backdrop:bg-black [-webkit-touch-callout:none]"
    >
      <div
        data-testid="clip-surface"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => setHover(null)}
        onContextMenu={(event) => event.preventDefault()}
        className="absolute inset-0 cursor-crosshair touch-none"
      >
        {pages.map(({ page, to }) => (
          <div
            key={page.index}
            data-clip-page={page.index}
            className={`absolute origin-top-left ${selection?.index === page.index ? 'z-1' : ''}`}
            style={to}
          >
            <img
              src={page.image.getAttribute('src') ?? page.image.src}
              alt={`Página ${page.index + 1}`}
              decoding="sync"
              draggable={false}
              className="pointer-events-none block h-full w-full"
              style={{ clipPath: insetCss(page.trim) }}
            />
            {!selection && (
              <>
                <div
                  className="absolute inset-0 bg-black/55 transition-opacity starting:opacity-0"
                  style={{ clipPath: insetCss(page.trim) }}
                />
                {panels.get(page.index)?.map((panel, order) => (
                  <div
                    key={order}
                    data-panel=""
                    className={`absolute border-fg transition-[opacity,scale] duration-300 ease-out starting:scale-96 starting:opacity-0 ${
                      panel === hover ? 'border-3 bg-fg/20' : 'border-2'
                    }`}
                    style={{ ...percent(panel), transitionDelay: `${order * PANEL_STAGGER_MS}ms` }}
                  />
                ))}
              </>
            )}
            {selection?.index === page.index && (
              <div
                data-selection=""
                className={`absolute cursor-move shadow-[0_0_0_9999px_rgb(0_0_0/0.74)] outline-3 outline-fg ${
                  selection.snap ? 'transition-[left,top,width,height] duration-200 ease-out' : ''
                }`}
                style={percent(selection.area)}
              >
                {HANDLES.map((handle) => (
                  <span
                    key={handle}
                    data-handle={handle}
                    className={`absolute flex size-8.5 -translate-1/2 items-center justify-center after:size-3 after:bg-fg ${HANDLE_POSITION[handle]}`}
                  />
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="pointer-events-none relative z-10 flex h-full flex-col">
        <div ref={stageRef} className="mt-[env(safe-area-inset-top)] min-h-0 flex-1" />
        <div className="pointer-events-auto flex flex-wrap items-center gap-2.5 bg-ground px-4 pt-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] sm:h-[calc(4.25rem+env(safe-area-inset-bottom))] sm:flex-nowrap sm:px-5 sm:pt-0 sm:pb-[env(safe-area-inset-bottom)]">
          <p role="status" className="min-w-0 flex-1 text-sm leading-tight font-semibold max-sm:basis-full">
            {title}
            <span className="block font-normal text-muted">{detail}</span>
          </p>
          {!selection && (
            <button type="button" onClick={chooseWhole} className={buttonClass('secondary', 'md', 'h-11 max-sm:flex-1')}>
              {strip ? 'Lo que se ve' : 'Página entera'}
            </button>
          )}
          <button type="button" onClick={close} className={buttonClass('secondary', 'md', 'h-11 max-sm:flex-1')}>
            Cancelar
          </button>
          {selection && (
            <button type="button" onClick={save} className={buttonClass('primary', 'md', 'h-11 max-sm:flex-1')}>
              Guardar recorte
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}

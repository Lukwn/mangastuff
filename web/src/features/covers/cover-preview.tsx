import { type KeyboardEvent, type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SpineFace } from '../../components/spine';
import { toneOf } from '../../lib/cover-tone';
import { SPINE_ART, spineColours } from '../../lib/spine';
import { type Framing, MAX_ZOOM, MIN_ZOOM, drag, sourceRect, zoomTo } from './framing';

/** Pixels of the frame each press of an arrow moves it. */
const KEY_STEP = 12;
const WHEEL_ZOOM = 1.06;
const SPINE_ART_SIZE = { width: 124, height: 186 };

function paint(canvas: HTMLCanvasElement, image: HTMLImageElement | null, framing: Framing, width: number) {
  const height = Math.round(width * 1.5);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const context = canvas.getContext('2d');
  if (!context) return;
  context.clearRect(0, 0, width, height);
  if (!image) return;
  context.imageSmoothingQuality = 'high';
  const rect = sourceRect({ width: image.naturalWidth, height: image.naturalHeight }, framing);
  context.drawImage(image, rect.x, rect.y, rect.width, rect.height, 0, 0, width, height);
}

/** The cover as it would look, and its spine. Dragged, zoomed or moved with the arrows. */
export function CoverPreview({
  image,
  framing,
  onFraming,
  title,
  total,
}: {
  image: HTMLImageElement | null;
  framing: Framing;
  /** Null while there is nothing to frame. */
  onFraming: ((update: (framing: Framing) => Framing) => void) | null;
  title: string;
  total: string | null;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const spineRef = useRef<HTMLCanvasElement>(null);
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
  const [frameWidth, setFrameWidth] = useState(0);
  const [tone, setTone] = useState<string | null>(null);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    setFrameWidth(frame.clientWidth);
    const observer = new ResizeObserver(() => setFrameWidth(frame.clientWidth));
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const spine = spineRef.current;
    if (!canvas || !spine) return;
    paint(canvas, image, framing, Math.round((frameWidth || 300) * window.devicePixelRatio));
    paint(spine, image, framing, SPINE_ART_SIZE.width);
    setTone(image ? toneOf(canvas) : null);
  }, [image, framing, frameWidth]);

  const move = (dx: number, dy: number) => {
    const width = frameRef.current?.clientWidth;
    if (!image || !width || !onFraming) return;
    const size = { width: image.naturalWidth, height: image.naturalHeight };
    onFraming((current) => drag(current, size, dx, dy, width));
  };

  // React's wheel listener is passive: the page would scroll while zooming.
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame || !onFraming) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const factor = event.deltaY < 0 ? WHEEL_ZOOM : 1 / WHEEL_ZOOM;
      onFraming((current) => zoomTo(current, current.zoom * factor));
    };
    frame.addEventListener('wheel', onWheel, { passive: false });
    return () => frame.removeEventListener('wheel', onWheel);
  }, [onFraming]);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!onFraming || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const onPointerMove = (event: PointerEvent) => {
    const last = pointer.current;
    if (last?.id !== event.pointerId) return;
    pointer.current = { id: last.id, x: event.clientX, y: event.clientY };
    move(event.clientX - last.x, event.clientY - last.y);
  };
  const release = () => {
    pointer.current = null;
  };
  const onKeyDown = (event: KeyboardEvent) => {
    // The arrows move the frame over the picture, so the picture goes the other way.
    const step = {
      ArrowLeft: [KEY_STEP, 0],
      ArrowRight: [-KEY_STEP, 0],
      ArrowUp: [0, KEY_STEP],
      ArrowDown: [0, -KEY_STEP],
    }[event.key];
    if (!step || !onFraming) return;
    event.preventDefault();
    move(step[0]!, step[1]!);
  };

  return (
    <div>
      <div className="grid h-[20.625rem] w-max max-w-full grid-cols-[auto_3.875rem] items-end gap-0.75 sm:h-[max(20.625rem,min(25rem,56vh))] lg:h-[min(32.5rem,62vh)]">
        <div
          ref={frameRef}
          role="group"
          aria-label="Encuadre de la portada"
          tabIndex={onFraming ? 0 : -1}
          title={onFraming ? 'Arrastra para encuadrar' : undefined}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={release}
          onPointerCancel={release}
          onKeyDown={onKeyDown}
          className={`relative aspect-[2/3] h-full overflow-hidden bg-solid ${
            onFraming ? 'cursor-grab touch-none active:cursor-grabbing' : ''
          }`}
        >
          <canvas ref={canvasRef} className="block h-full w-full" />
        </div>
        <div className="relative h-[94%] overflow-hidden transition-colors duration-300" style={spineColours(tone)}>
          <SpineFace
            title={title}
            total={total}
            art={<canvas ref={spineRef} {...SPINE_ART_SIZE} className={SPINE_ART} />}
          />
        </div>
      </div>
      <label className="mt-3.5 flex max-w-[20.625rem] items-center gap-3.5 text-sm text-soft">
        Zoom
        <input
          type="range"
          min={MIN_ZOOM}
          max={MAX_ZOOM}
          step={0.01}
          value={framing.zoom}
          disabled={!onFraming}
          onChange={(event) => {
            const zoom = Number(event.target.value);
            onFraming?.((current) => zoomTo(current, zoom));
          }}
          className="h-7 min-w-0 flex-1 accent-fg disabled:opacity-40"
        />
      </label>
    </div>
  );
}

import { memo, useCallback } from 'react';
import type { ImageSize, PreloadStatus } from '../image-preloader';
import type { CascadeWidthMode } from '../reader-settings';

/** Placeholder size until the real one is known (typical manga page ratio). */
const ESTIMATED_PAGE_SIZE: ImageSize = { width: 720, height: 1040 };

interface CascadePageProps {
  index: number;
  url: string;
  size: ImageSize | undefined;
  widthMode: CascadeWidthMode;
  /** Inside the render window. */
  inWindow: boolean;
  status: PreloadStatus | undefined;
  registerPage: (index: number, element: HTMLDivElement | null) => void;
  onRetry: (url: string) => void;
}

/**
 * One page slot. The wrapper always exists and reserves the page height via
 * aspect-ratio, so unmounting far images never moves the scroll position.
 */
export const CascadePage = memo(function CascadePage({
  index,
  url,
  size,
  widthMode,
  inWindow,
  status,
  registerPage,
  onRetry,
}: CascadePageProps) {
  const setRef = useCallback((element: HTMLDivElement | null) => registerPage(index, element), [registerPage, index]);

  const { width, height } = size ?? ESTIMATED_PAGE_SIZE;
  const showImage = inWindow && status === 'ready';

  return (
    <div
      ref={setRef}
      data-page-index={index}
      className="relative mx-auto"
      style={{
        aspectRatio: `${width} / ${height}`,
        width: widthMode === 'original' ? `${width}px` : '100%',
        maxWidth: '100%',
      }}
    >
      {showImage && (
        <img
          src={url}
          alt={`Página ${index + 1}`}
          width={width}
          height={height}
          draggable={false}
          className="block h-full w-full select-none [-webkit-touch-callout:none]"
        />
      )}
      {inWindow && status === 'error' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-sm text-neutral-400">
          <p>No se pudo cargar la página {index + 1}</p>
          <button
            type="button"
            onClick={() => onRetry(url)}
            className="rounded-md bg-neutral-800 px-4 py-2 text-neutral-100 hover:bg-neutral-700"
          >
            Reintentar
          </button>
        </div>
      )}
      {!showImage && status !== 'error' && (
        <div className="absolute inset-0 flex items-center justify-center text-4xl font-semibold text-neutral-800">
          {index + 1}
        </div>
      )}
    </div>
  );
});

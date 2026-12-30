import { memo, useCallback } from 'react';
import { buttonClass } from '../../../components/styles';
import type { ImageSize, PreloadStatus } from '../image-preloader';
import type { CascadeWidthMode } from '../reader-settings';
import { pageBox } from './page-layout';

/** Placeholder size until the real one is known (typical manga page ratio). */
const ESTIMATED_PAGE_SIZE: ImageSize = { width: 720, height: 1040 };

interface CascadePageProps {
  index: number;
  url: string;
  size: ImageSize | undefined;
  widthMode: CascadeWidthMode;
  /** A webtoon: no page is widened. */
  strip: boolean;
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
  strip,
  inWindow,
  status,
  registerPage,
  onRetry,
}: CascadePageProps) {
  const setRef = useCallback((element: HTMLDivElement | null) => registerPage(index, element), [registerPage, index]);

  const shown = size ?? ESTIMATED_PAGE_SIZE;
  const { width, height } = shown;
  const showImage = inWindow && status === 'ready';

  return (
    <div
      ref={setRef}
      data-page-index={index}
      // Not auto margins: they do not centre a box wider than the column.
      className="relative self-center"
      style={pageBox(shown, widthMode, strip)}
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
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-sm text-muted">
          <p>No se pudo cargar la página {index + 1}</p>
          <button
            type="button"
            onClick={() => onRetry(url)}
            className={buttonClass()}
          >
            Reintentar
          </button>
        </div>
      )}
      {!showImage && status !== 'error' && (
        <div className="absolute inset-0 flex items-center justify-center text-5xl font-extrabold text-raised tabular-nums">
          {index + 1}
        </div>
      )}
    </div>
  );
});

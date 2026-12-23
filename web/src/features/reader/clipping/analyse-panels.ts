import type { Area } from '../../clips/clips-api';
import { type Pixels, findPanels } from './find-panels';

const FLOOD_WIDTH = 480;
const FINE_WIDTH = 800;
/** Ceiling for the large copy: a webtoon strip must not allocate hundreds of megabytes. */
const MAX_PIXELS = 1_600_000;

/** Panels inside `region` of a decoded page, in fractions of the whole page. */
export function analysePanels(image: HTMLImageElement, region: Area): Area[] {
  const sourceWidth = image.naturalWidth * region.width;
  const sourceHeight = image.naturalHeight * region.height;
  const scale = Math.min(1, FINE_WIDTH / sourceWidth, Math.sqrt(MAX_PIXELS / (sourceWidth * sourceHeight)));
  const fine = readPixels(image, region, Math.round(sourceWidth * scale));
  const floodWidth = Math.min(FLOOD_WIDTH, fine.width);
  const flood = floodWidth === fine.width ? fine : readPixels(image, region, floodWidth);
  return findPanels(flood, fine).map((panel) => ({
    x: region.x + panel.x * region.width,
    y: region.y + panel.y * region.height,
    width: panel.width * region.width,
    height: panel.height * region.height,
  }));
}

function readPixels(image: HTMLImageElement, region: Area, width: number): Pixels {
  const sourceWidth = image.naturalWidth * region.width;
  const sourceHeight = image.naturalHeight * region.height;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, Math.round((canvas.width * sourceHeight) / sourceWidth));
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(
    image,
    image.naturalWidth * region.x,
    image.naturalHeight * region.y,
    sourceWidth,
    sourceHeight,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

import type { Area } from '../../clips/clips-api';

const MAX_SIDE = 2400;
const QUALITY = 0.92;
/** What the storage service takes for a clipping. */
const MAX_BYTES = 4_000_000;

/** The chosen part of a decoded page at full resolution. */
export function cropCanvas(image: HTMLImageElement, area: Area): HTMLCanvasElement {
  const sourceWidth = image.naturalWidth * area.width;
  const sourceHeight = image.naturalHeight * area.height;
  const scale = Math.min(1, MAX_SIDE / Math.max(sourceWidth, sourceHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sourceWidth * scale));
  canvas.height = Math.max(1, Math.round(sourceHeight * scale));
  canvas
    .getContext('2d')!
    .drawImage(
      image,
      image.naturalWidth * area.x,
      image.naturalHeight * area.y,
      sourceWidth,
      sourceHeight,
      0,
      0,
      canvas.width,
      canvas.height,
    );
  return canvas;
}

const toBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode the image'))), type, QUALITY);
  });

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(new Error('Could not read the image'));
    reader.readAsDataURL(blob);
  });

/** WebP, or JPEG where the browser cannot write it (Safari); smaller until the service takes it. */
export async function encodeImage(
  source: HTMLCanvasElement,
  maxBytes = MAX_BYTES,
): Promise<{ image: string; width: number; height: number }> {
  let canvas = source;
  for (;;) {
    let blob = await toBlob(canvas, 'image/webp');
    if (blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg');
    if (blob.size <= maxBytes || Math.max(canvas.width, canvas.height) < 400) {
      return { image: await toBase64(blob), width: canvas.width, height: canvas.height };
    }
    const smaller = document.createElement('canvas');
    smaller.width = Math.round(canvas.width * 0.75);
    smaller.height = Math.round(canvas.height * 0.75);
    smaller.getContext('2d')!.drawImage(canvas, 0, 0, smaller.width, smaller.height);
    canvas = smaller;
  }
}

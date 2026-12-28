import { ConnectionError } from '../../lib/server-fetch';
import { type Clip, request } from './clips-api';

const EXTENSIONS: Partial<Record<string, string>> = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };

/** Characters no file system accepts in a name, control ones included. */
const FORBIDDEN = /[\\/:*?"<>|\p{Cc}]/gu;
const MAX_PART = 80;

/** Safari cancels a download whose URL is revoked at once. */
const REVOKE_DELAY_MS = 60_000;

const namePart = (text: string) => Array.from(text.replace(FORBIDDEN, '_')).slice(0, MAX_PART).join('').trim();

/**
 * The name of the saved file. The extension is that of the image: chapter names have dots
 * («Cap. 1»), so the browser would not add one.
 */
export function clipFileName(clip: Pick<Clip, 'mangaTitle' | 'chapterName' | 'page'>, mimeType: string): string {
  const extension = EXTENSIONS[mimeType];
  if (!extension) throw new Error('La imagen no tiene un formato conocido.');
  return `${namePart(clip.mangaTitle)} - ${namePart(clip.chapterName)}, página ${clip.page + 1}.${extension}`;
}

/** Saves the stored image of a clipping, as it is. */
export async function downloadClip(clip: Clip): Promise<void> {
  const response = await request(`/${encodeURIComponent(clip.id)}/image`);
  let image: Blob;
  try {
    image = await response.blob();
  } catch (error) {
    throw new ConnectionError('No hay conexión con el servidor.', { cause: error });
  }
  const link = document.createElement('a');
  link.download = clipFileName(clip, image.type);
  const url = URL.createObjectURL(image);
  link.href = url;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}

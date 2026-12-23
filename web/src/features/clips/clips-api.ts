import { authorizedFetch } from '../../lib/authorized-fetch';

/** A rectangle in fractions (0..1) of a page. */
export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Clip {
  id: string;
  mangaId: number;
  mangaTitle: string;
  chapterId: number;
  chapterName: string;
  /** 0-based. */
  page: number;
  pageCount: number;
  area: Area;
  /** Pixels of the crop. */
  width: number;
  height: number;
  /** Milliseconds. */
  createdAt: number;
  imageUrl: string;
}

export type NewClip = Omit<Clip, 'id' | 'createdAt' | 'imageUrl'> & {
  /** Base64, without the `data:` prefix. */
  image: string;
};

const ENDPOINT = '/api/clips';

const ERRORS: Partial<Record<number, string>> = {
  401: 'Hay que volver a iniciar sesión.',
  404: 'Ya no existe.',
  413: 'La imagen es demasiado grande.',
  502: 'El servidor de recortes no responde.',
  507: 'No caben más recortes: quita alguno antes.',
};

/** A request to the storage service; `errors` replaces the messages that differ for its route. */
export async function request(path: string, init?: RequestInit, errors?: Partial<Record<number, string>>): Promise<Response> {
  const response = await authorizedFetch(`${ENDPOINT}${path}`, init);
  if (response.ok) return response;
  const message = errors?.[response.status] ?? ERRORS[response.status];
  throw new Error(message ?? `Error ${response.status} del servidor.`);
}

export const JSON_HEADERS = { 'Content-Type': 'application/json' };

export async function listClips(signal?: AbortSignal): Promise<Clip[]> {
  const body = (await (await request('', { signal })).json()) as { clips: Clip[] };
  return body.clips;
}

export async function createClip(clip: NewClip): Promise<Clip> {
  const response = await request('', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(clip) });
  return (await response.json()) as Clip;
}

export async function deleteClip(id: string): Promise<void> {
  await request(`/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function restoreClip(id: string): Promise<Clip> {
  const response = await request(`/${encodeURIComponent(id)}/restore`, { method: 'POST', headers: JSON_HEADERS });
  return (await response.json()) as Clip;
}

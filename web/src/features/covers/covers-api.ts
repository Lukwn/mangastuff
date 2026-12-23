import { JSON_HEADERS, request } from '../clips/clips-api';

export interface UploadedCover {
  id: string;
  imageUrl: string;
}

export interface Volume {
  volume: string;
  /** Every edition, in any order of locales. */
  covers: { locale: string; imageUrl: string }[];
  /** First and last chapter in it, when known. */
  chapters: [first: number, last: number] | null;
}

/** The most the service takes for a cover. */
export const MAX_COVER_BYTES = 1024 * 1024;

export async function uploadCover(image: string): Promise<UploadedCover> {
  const response = await request(
    '/covers',
    { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ image }) },
    { 507: 'No caben más portadas.' },
  );
  return (await response.json()) as UploadedCover;
}

export async function fetchVolumes(anilistId: number, titles: readonly string[], signal?: AbortSignal): Promise<Volume[]> {
  const params = new URLSearchParams({ anilist: String(anilistId) });
  for (const title of titles) params.append('title', title);
  const response = await request(`/volumes?${params}`, { signal }, { 502: 'MangaDex no responde.' });
  return ((await response.json()) as { volumes: Volume[] }).volumes;
}

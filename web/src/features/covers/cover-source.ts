import type { Clip } from '../clips/clips-api';

/** A picture that can be made the cover: shown at once from `preview`, kept from `full`. */
export interface CoverSource {
  key: string;
  preview: string;
  full: string;
}

export const clipSource = (clip: Clip): CoverSource => ({
  key: `clip:${clip.id}`,
  preview: clip.imageUrl,
  full: clip.imageUrl,
});

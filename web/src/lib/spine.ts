import type { CSSProperties } from 'react';
import { isLight } from './cover-tone';

/** The piece of the cover printed at the top of a spine. */
export const SPINE_ART = 'h-[21%] w-full flex-none object-cover object-[50%_25%]';

/** Background and ink of a spine of that tone (grey while it is unknown). */
export function spineColours(tone: string | null): CSSProperties {
  return { backgroundColor: tone ?? '#3a3a3a', color: !tone || !isLight(tone) ? '#fff' : '#0b0b0b' };
}

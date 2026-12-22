import type { CSSProperties } from 'react';

/** Style for a `range` input, so its track shows the travelled part. */
export function rangeFill(value: number, min: number, max: number, rtl = false): CSSProperties {
  const percent = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return { '--fill': `${percent}%`, '--side': rtl ? 'left' : 'right' } as CSSProperties;
}

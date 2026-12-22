import { describe, expect, it } from 'vitest';
import icon from '../../public/icon.svg?raw';
import css from '../index.css?raw';
import { ACCENTS, accentIcon, accentManifest, DEFAULT_ACCENT } from './accents';

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const defaultColor = ACCENTS.find((accent) => accent.id === DEFAULT_ACCENT)?.color;

describe('accents', () => {
  it('have unique ids', () => {
    expect(new Set(ACCENTS.map((accent) => accent.id)).size).toBe(ACCENTS.length);
  });

  it('are all readable on the page colour', () => {
    for (const { id, color } of ACCENTS) {
      const contrast = (luminance(color) + 0.05) / (luminance('#0b0b0b') + 0.05);
      expect(contrast, id).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('default to the colour of the styles and the icon', () => {
    expect(css).toContain(`--color-obi: ${defaultColor};`);
    expect(icon).toContain(`fill="${defaultColor}"`);
  });

  it('name their icon and manifest', () => {
    expect(accentIcon('yellow')).toBe('/icon.svg');
    expect(accentIcon('red')).toBe('/icon-red.svg');
    expect(accentManifest('yellow')).toBe('/manifest.webmanifest');
    expect(accentManifest('red')).toBe('/manifest-red.webmanifest');
  });
});

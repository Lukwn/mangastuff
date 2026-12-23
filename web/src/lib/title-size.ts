// Size of a headline of any length without measuring it: how wide its letters are is known,
// so the stylesheet can choose the number of lines that lets it be printed largest.

/** Advance of the letters of the title font at weight 900, in em. */
const ADVANCES: readonly (readonly [letters: string, em: number])[] = [
  [' ', 0.13],
  ["ijl'’", 0.2],
  ['IJ:.,!()·', 0.25],
  ['frt', 0.32],
  ['mwM', 0.59],
  ['W', 0.65],
];

/** Taller blocks of text would no longer be a title. */
const MAX_LINES = 5;
export const TITLE_LINE_HEIGHT = 0.88;

function advance(letter: string): number {
  for (const [letters, em] of ADVANCES) if (letters.includes(letter)) return em;
  if (letter >= '\u2e80') return 1; // Japanese, Chinese and Korean come from another font.
  return letter !== letter.toLowerCase() ? 0.475 : 0.41;
}

export function textWidth(text: string): number {
  return [...text].reduce((width, letter) => width + advance(letter), 0);
}

/** Width of the widest line, in em, when the words are split as evenly as possible. */
export function widthInLines(words: readonly number[], lines: number): number {
  const total = (from: number, to: number) =>
    words.slice(from, to).reduce((sum, word) => sum + word, 0) + advance(' ') * (to - from - 1);
  // best[i]: the narrowest for the first i words with the lines used so far.
  let best = words.map((_, index) => total(0, index + 1));
  for (let line = 1; line < lines; line++) {
    best = best.map((current, last) => {
      let narrowest = current;
      for (let cut = 0; cut < last; cut++) {
        narrowest = Math.min(narrowest, Math.max(best[cut]!, total(cut + 1, last + 1)));
      }
      return narrowest;
    });
  }
  return best.at(-1) ?? 0;
}

/**
 * CSS font size that fills a box: `--title-w` wide and `--title-h` high, never over
 * `--title-max`. To be used with `text-wrap: balance`.
 */
export function titleSize(title: string, maxLines = MAX_LINES): string {
  const words = title.trim().split(/\s+/).map(textWidth);
  const options: string[] = [];
  for (let lines = 1; lines <= Math.min(maxLines, words.length); lines++) {
    // What the block has on its right, and some room for error.
    const width = (widthInLines(words, lines) * 1.02 + 0.12).toFixed(2);
    options.push(`min(var(--title-h) / ${(lines * TITLE_LINE_HEIGHT).toFixed(2)}, var(--title-w) / ${width})`);
  }
  return `min(var(--title-max), max(${options.join(', ')}))`;
}

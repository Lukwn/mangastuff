import { printOfImage } from './cover-tone';
import { crossOriginOf } from './cross-origin';
import { INK_WIDTH, inkIn } from './ink';

export interface CoverPrint {
  /** Colour the cover is printed over. */
  paper: string;
  /** Transparent where the paper shows. */
  ink: HTMLCanvasElement;
}

/** Each one takes some 6 MB. */
const MAX_KEPT = 6;

interface Entry {
  work: Promise<CoverPrint | null>;
  print?: CoverPrint;
}

const entries = new Map<string, Entry>();

async function makePrint(cover: string): Promise<CoverPrint | null> {
  try {
    const image = new Image();
    // Without it, a cover from elsewhere (AniList) would taint the canvas.
    image.crossOrigin = crossOriginOf(cover) ?? null;
    image.src = cover;
    await image.decode();
    const print = printOfImage(image);
    if (!print) return null;
    const ink = document.createElement('canvas');
    ink.width = INK_WIDTH;
    const fullHeight = Math.round((INK_WIDTH * image.naturalHeight) / image.naturalWidth);
    ink.height = Math.min(2 * INK_WIDTH, fullHeight);
    const context = ink.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, INK_WIDTH, fullHeight);
    const drawn = context.getImageData(0, 0, ink.width, ink.height);
    drawn.data.set(inkIn(drawn.data, ink.width, ink.height, print.exposure));
    context.putImageData(drawn, 0, 0);
    return { paper: print.paper, ink };
  } catch {
    return null; // Missing or unreadable cover.
  }
}

/** The print of a cover, if it has already been made. */
export function knownPrint(cover: string): CoverPrint | undefined {
  return entries.get(cover)?.print;
}

/** Prints a cover in one ink, once for all who ask for it. Null if it cannot be done. */
export function printCover(cover: string): Promise<CoverPrint | null> {
  const entry = entries.get(cover) ?? { work: makePrint(cover) };
  // To the end of the list: the first ones are dropped.
  entries.delete(cover);
  entries.set(cover, entry);
  for (const key of [...entries.keys()].slice(0, -MAX_KEPT)) entries.delete(key);
  return entry.work.then((print) => {
    if (print) entry.print = print;
    else if (entries.get(cover) === entry) entries.delete(cover);
    return print;
  });
}

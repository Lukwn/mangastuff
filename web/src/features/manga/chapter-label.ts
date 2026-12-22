interface Chapter {
  name: string;
  chapterNumber: number;
}

/** «59», «12.5», or null when the source does not number it. */
export function chapterNumber({ chapterNumber: number }: Pick<Chapter, 'chapterNumber'>): string | null {
  return number >= 0 ? String(Math.round(number * 100) / 100) : null;
}

const PREFIX =
  /^\s*(?:vol(?:ume|umen|\.)?\s*\d+[\s,.:-]*)?(?:chapter|cap[ií]tulo|episode|episodio|cap|ch|ep)?[\s.:#-]*0*(\d+(?:[.,]\d+)?)/i;

/** What the name says besides the number, which is printed apart: «Chapter 59: The duel» → «The duel». */
export function chapterTitle(chapter: Chapter): string {
  const name = chapter.name.trim();
  if (chapter.chapterNumber < 0) return name;
  const match = PREFIX.exec(name);
  if (!match || Number(match[1]!.replace(',', '.')) !== Number(chapterNumber(chapter))) return name;
  const rest = name.slice(match[0].length);
  // «59th night», «3D»: that number was part of a word.
  if (/^[\p{L}\p{N}]/u.test(rest)) return name;
  return rest.replace(/^[\s.:,–—-]+/u, '').trim();
}

/** For sentences: «el 59», or its name when it has no number. */
export function chapterReference(chapter: Chapter): string {
  const number = chapterNumber(chapter);
  return number === null ? chapter.name : `el ${number}`;
}

import type { ChapterListItemFragment } from '../../graphql/generated/graphql';

const DAY_S = 86_400;
const WINDOW_DAYS = 30;
/** With fewer chapters or days there is no pace to speak of. */
const MIN_CHAPTERS = 3;
const MIN_DAYS = 3;

const monthName = new Intl.DateTimeFormat('es-ES', { month: 'long' });

/** When the last chapter would be reached at the pace of the last month: «en mayo». */
export function finishDate(
  chapters: readonly Pick<ChapterListItemFragment, 'lastReadAt' | 'isRead'>[],
  now: Date,
): string | null {
  const nowS = now.getTime() / 1000;
  const recent = chapters
    .map((chapter) => Number(chapter.lastReadAt))
    .filter((readAt) => readAt > nowS - WINDOW_DAYS * DAY_S);
  const left = chapters.filter((chapter) => !chapter.isRead).length;
  if (recent.length < MIN_CHAPTERS || left < 2) return null;

  const days = Math.max(MIN_DAYS, (nowS - Math.min(...recent)) / DAY_S);
  const daysLeft = (left * days) / recent.length;
  if (daysLeft < 2) return 'mañana';
  if (daysLeft < 7) return `en ${Math.round(daysLeft)} días`;
  const end = new Date(now.getTime() + daysLeft * DAY_S * 1000);
  if (end.getFullYear() > now.getFullYear() + 1) return `en ${end.getFullYear()}`;
  if (end.getMonth() === now.getMonth() && end.getFullYear() === now.getFullYear()) return 'este mes';
  // Eleven months away and next month must not sound alike.
  const months = (end.getFullYear() - now.getFullYear()) * 12 + end.getMonth() - now.getMonth();
  return months < 11 ? `en ${monthName.format(end)}` : `en ${monthName.format(end)} de ${end.getFullYear()}`;
}

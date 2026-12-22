const formatter = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
const DAY_MS = 86_400_000;

/** «hoy», «ayer», «hace 5 días», «hace 2 meses»… counting calendar days. */
export function relativeDay(timestampMs: number, now = new Date()): string {
  const midnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((midnight(new Date(timestampMs)) - midnight(now)) / DAY_MS);
  if (days > -30) return formatter.format(days, 'day');
  if (days > -365) return formatter.format(Math.round(days / 30), 'month');
  return formatter.format(Math.round(days / 365), 'year');
}

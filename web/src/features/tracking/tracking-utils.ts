import type { TrackerItemFragment } from '../../graphql/generated/graphql';

/** Suwayomi names the statuses in English. */
const STATUS_LABELS: Record<string, string> = {
  Reading: 'Leyendo',
  Completed: 'Completado',
  'On hold': 'En pausa',
  Dropped: 'Abandonado',
  'Plan to read': 'Pendiente',
  Rereading: 'Releyendo',
  'Reading List': 'Leyendo',
  'Wish List': 'Pendiente',
  'Complete List': 'Completado',
  'Unfinished List': 'Abandonado',
  'On Hold List': 'En pausa',
};

export const trackStatusLabel = (name: string) => STATUS_LABELS[name] ?? name;

export const isTrackerReady = (tracker: Pick<TrackerItemFragment, 'isLoggedIn' | 'isTokenExpired'>) =>
  tracker.isLoggedIn && !tracker.isTokenExpired;

/** Where the site's permission page has to come back to. */
export const OAUTH_CALLBACK_PATH = '/tracker/login/oauth';

/**
 * Permission page of a site. It returns to suwayomi.org (the address the app is
 * registered with), which reads `state` to send the browser back here.
 */
export function oauthUrl(tracker: { id: number; name: string; authUrl: string }, origin: string): string {
  const state = JSON.stringify({
    redirectUrl: origin + OAUTH_CALLBACK_PATH,
    trackerId: tracker.id,
    trackerName: tracker.name,
  });
  return `${tracker.authUrl}&state=${encodeURIComponent(state)}`;
}

/** Tracker of an OAuth callback; some sites answer in the query and others in the hash. */
export function callbackTrackerId(url: URL): number | null {
  const raw = url.searchParams.get('state') ?? new URLSearchParams(url.hash.slice(1)).get('state');
  if (raw === null) return null;
  try {
    const state: unknown = JSON.parse(raw);
    if (typeof state !== 'object' || state === null || !('trackerId' in state)) return null;
    const id = Number(state.trackerId);
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

/** Search results with the entry already known (from AniList) first. */
export function withKnownFirst<T extends { remoteId: string }>(results: readonly T[], knownId: number | null): T[] {
  if (knownId === null) return [...results];
  const isKnown = (result: T) => result.remoteId === String(knownId);
  return [...results.filter(isKnown), ...results.filter((result) => !isKnown(result))];
}

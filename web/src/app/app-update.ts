import type { registerSW } from 'virtual:pwa-register';

const CHECK_EVERY_MS = 60 * 60_000;
const READER_PATH = /^\/manga\/[^/]+\/chapter\/[^/]+/;

/** Whether the page can reload now without anyone seeing it or losing anything. */
export function canReload(page: Document, pathname: string): boolean {
  if (page.visibilityState !== 'hidden') return false;
  if (READER_PATH.test(pathname)) return false;
  if (page.querySelector('dialog[open]')) return false;
  return !page.activeElement?.matches('input, textarea, select');
}

/** Registers the service worker; new versions are applied while the tab is hidden. */
export function startAppUpdates(register: typeof registerSW): void {
  let waiting = false;
  // The new worker is already in charge (this tab or another one activated it).
  let activated = false;
  let registration: ServiceWorkerRegistration | undefined;
  let checkedAt = Date.now();

  const apply = () => {
    if (!canReload(document, window.location.pathname)) return;
    if (activated) window.location.reload();
    else if (waiting) void updateServiceWorker(true);
  };

  const updateServiceWorker = register({
    immediate: true,
    onNeedRefresh: () => {
      waiting = true;
      apply();
    },
    // Without it, activating from another tab would reload this one in front of the user.
    onNeedReload: () => {
      activated = true;
      apply();
    },
    onRegisteredSW: (_url, registered) => {
      registration = registered;
    },
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      apply();
    } else if (registration && Date.now() - checkedAt >= CHECK_EVERY_MS) {
      checkedAt = Date.now();
      // Rejects when offline.
      registration.update().catch(() => undefined);
    }
  });
}

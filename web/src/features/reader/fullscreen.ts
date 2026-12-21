/** Toggles document fullscreen. No-op where unsupported (e.g. iPhone Safari). */
export function toggleFullscreen(): void {
  if (!document.fullscreenEnabled) return;
  const request = document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen();
  request.catch(() => {
    // Denied (no user gesture, browser policy): nothing to recover.
  });
}

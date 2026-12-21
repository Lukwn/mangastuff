import { useCallback, useEffect, useRef, useState } from 'react';

const HIDE_DELAY_MS = 2500;
/** Scrolling more than this hides the controls. */
const SCROLL_HIDE_THRESHOLD_PX = 40;
/** Mouse within this distance of the top/bottom edge reveals the controls (desktop). */
const EDGE_REVEAL_PX = 96;
const MOUSE_THROTTLE_MS = 250;
/** After `show()`, scrolling does not hide the controls (e.g. scroll caused by the scrubber). */
const SHOW_SCROLL_GRACE_MS = 600;

/**
 * Reader controls visibility: visible at start, auto-hide after inactivity, hidden on
 * scroll, toggled by tapping, revealed by moving the mouse to an edge. `pinned` keeps
 * them visible (e.g. while the settings panel is open).
 */
export function useAutoHide(pinned: boolean) {
  const [visible, setVisible] = useState(true);
  const [interaction, setInteraction] = useState(0);
  const lastMouseReveal = useRef(0);
  const scrollHideBlockedUntil = useRef(0);

  const show = useCallback(() => {
    scrollHideBlockedUntil.current = performance.now() + SHOW_SCROLL_GRACE_MS;
    setVisible(true);
    setInteraction((count) => count + 1);
  }, []);

  const toggle = useCallback(() => {
    setVisible((current) => !current);
    setInteraction((count) => count + 1);
  }, []);

  useEffect(() => {
    if (!visible || pinned) return;
    const id = window.setTimeout(() => setVisible(false), HIDE_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [visible, pinned, interaction]);

  useEffect(() => {
    if (pinned) return;
    let lastY = window.scrollY;
    const onScroll = () => {
      if (performance.now() < scrollHideBlockedUntil.current) {
        lastY = window.scrollY;
        return;
      }
      if (Math.abs(window.scrollY - lastY) > SCROLL_HIDE_THRESHOLD_PX) {
        lastY = window.scrollY;
        setVisible(false);
      }
    };
    const onMouseMove = (event: globalThis.MouseEvent) => {
      const nearEdge = event.clientY < EDGE_REVEAL_PX || event.clientY > window.innerHeight - EDGE_REVEAL_PX;
      const now = performance.now();
      if (nearEdge && now - lastMouseReveal.current > MOUSE_THROTTLE_MS) {
        lastMouseReveal.current = now;
        show();
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('mousemove', onMouseMove);
    };
  }, [pinned, show]);

  return { visible: visible || pinned, show, toggle };
}

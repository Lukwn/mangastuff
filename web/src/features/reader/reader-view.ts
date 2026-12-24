/** Delta in reading order: +1 = forward, -1 = backward. */
export type StepDelta = 1 | -1;

export interface StepOptions {
  /**
   * Scroll inside a page taller than the screen before turning it (Space / PageDown).
   * Arrow keys and taps turn straight away.
   */
  scrollFirst?: boolean;
  /** A key kept down: it does not run through the chapters. */
  held?: boolean;
}

/**
 * What the session (keyboard, controls) can ask of any reading mode. Directions are
 * already in reading order: the session maps physical left/right per direction.
 */
export interface ReaderViewHandle {
  step: (delta: StepDelta, options?: StepOptions) => void;
  /**
   * Jumps straight to a page. In cascade, use instead of native Home/End or scrollbar
   * jumps, whose target is computed from estimated heights and drifts as real sizes arrive.
   */
  goToPage: (index: number) => void;
}

/** Physical side (key, tap or swipe) → reading-order delta. */
export function sideToDelta(side: 'left' | 'right', rtl: boolean): StepDelta {
  const forward = side === 'right' ? !rtl : rtl;
  return forward ? 1 : -1;
}

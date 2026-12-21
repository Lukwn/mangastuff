/** Router state set when going back from the start of the next chapter. */
export interface ReaderLocationState {
  startAt: 'end';
}

export function isStartAtEndState(state: unknown): boolean {
  return typeof state === 'object' && state !== null && (state as Partial<ReaderLocationState>).startAt === 'end';
}

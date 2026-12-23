/** Router state of the reader. */
export interface ReaderLocationState {
  /** Going back from the start of the next chapter. */
  startAt?: 'end';
  /** Visiting a given page (0-based), e.g. the one a clipping was cut from. */
  page?: number;
}

export function isStartAtEndState(state: unknown): boolean {
  return typeof state === 'object' && state !== null && (state as ReaderLocationState).startAt === 'end';
}

export function pageFromState(state: unknown): number | undefined {
  const page = typeof state === 'object' && state !== null ? (state as ReaderLocationState).page : undefined;
  return typeof page === 'number' && Number.isInteger(page) ? page : undefined;
}

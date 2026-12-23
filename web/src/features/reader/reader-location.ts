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

/** Router state of the closing page of a series. */
export interface EndingLocationState {
  /** Chapter the reader has just finished: it may not be saved as read yet. */
  justRead?: number;
}

export function justReadFromState(state: unknown): number | undefined {
  const id = typeof state === 'object' && state !== null ? (state as EndingLocationState).justRead : undefined;
  return typeof id === 'number' && Number.isInteger(id) ? id : undefined;
}

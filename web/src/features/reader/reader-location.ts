/** Router state of what is read inside «El número de la semana»: the reader and its pages. */
export interface IssueLocationState {
  issue?: true;
  /** The page below in the history is the issue's: going back to it is going back. */
  over?: true;
}

export function issueFromState(state: unknown): IssueLocationState | undefined {
  if (typeof state !== 'object' || state === null) return undefined;
  const { issue, over } = state as IssueLocationState;
  return issue === true ? { issue, ...(over === true ? { over } : {}) } : undefined;
}

/** Router state of the reader. */
export interface ReaderLocationState extends IssueLocationState {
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

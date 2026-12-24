import { createContext, useContext } from 'react';

/** What the pages without an illustration of their own borrow one from; the layout provides it. */
export interface PageArt {
  /** A cover of the library. */
  cover: string | null;
  /** The library is still loading: there may be a cover yet. */
  pending: boolean;
  /** Says whether a strip of art is showing behind the navigation bar. */
  setOverArt: (over: boolean) => void;
}

export const PageArtContext = createContext<PageArt>({ cover: null, pending: false, setOverArt: () => {} });

export const usePageArt = (): PageArt => useContext(PageArtContext);

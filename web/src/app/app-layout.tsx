import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useCallback, useMemo, useState } from 'react';
import { NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { PageArtContext } from '../components/page-art';
import { AccountDialog } from '../features/auth/account-dialog';
import { useDownloadStatus } from '../features/downloads/download-queries';
import { libraryMangasQueryOptions } from '../features/library/library-queries';
import { coverManga } from '../features/library/library-utils';
import { SearchOverlay } from '../features/search/search-overlay';
import { useTypeToSearch } from '../features/search/use-type-to-search';
import { AboutServerDocument } from '../graphql/generated/graphql';
import { useAuthStore } from '../lib/auth';
import { execute } from '../lib/graphql-client';
import { coverOf } from '../lib/own-cover';
import { useCan } from '../lib/permissions';
import { queryKeys } from '../lib/query-keys';
import { sharpCoverOf } from '../lib/sharpest-cover';
import { IndexButton, IndexLink, IndexPanel } from './index-panel';

interface NavItem {
  to: string;
  label: string;
}

const MAIN_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Inicio' },
  { to: '/library', label: 'Biblioteca' },
  { to: '/browse', label: 'Explorar' },
];
const DOWNLOADS: NavItem = { to: '/downloads', label: 'Descargas' };
const EXTENSIONS: NavItem = { to: '/extensions', label: 'Extensiones' };
/** Inside «Más»; on phones, downloads too. */
const OTHER_ITEMS: readonly NavItem[] = [
  { to: '/clips', label: 'Recortes' },
  { to: '/history', label: 'Historial' },
  { to: '/tracking', label: 'Seguimiento' },
  EXTENSIONS,
];

export function AppLayout() {
  const [accountOpen, setAccountOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  /** What the search starts with; null when it is closed. */
  const [search, setSearch] = useState<string | null>(null);
  useTypeToSearch(useCallback((letter: string) => setSearch(letter), []));

  const { pathname } = useLocation();
  const hasSession = useAuthStore((state) => state.accessToken !== null);
  const canDownload = useCan('DOWNLOAD_CHAPTERS');
  const canInstall = useCan('INSTALL_EXTENSIONS');
  const downloads = useDownloadStatus();
  const queueCount = canDownload ? (downloads.data?.queue.length ?? 0) : 0;
  const others = canInstall ? OTHER_ITEMS : OTHER_ITEMS.filter((item) => item !== EXTENSIONS);
  const about = useQuery({
    queryKey: queryKeys.aboutServer,
    queryFn: ({ signal }) => execute(AboutServerDocument, undefined, { signal }),
    staleTime: Infinity,
  });
  const serverLabel = about.isError
    ? 'Sin conexión con Suwayomi'
    : about.data && `${about.data.aboutServer.name} ${about.data.aboutServer.version}`;
  const inOthers = others.some((item) => pathname.startsWith(item.to));
  const inDownloads = pathname.startsWith(DOWNLOADS.to);
  /** These start with an illustration: the bar only takes a corner of it. */
  const startsWithArt = pathname === '/' || pathname.startsWith('/manga/');
  // The other pages borrow a cover from the library for their illustration.
  const library = useQuery({ ...libraryMangasQueryOptions(), enabled: !startsWithArt });
  const dressing = useMemo(() => coverManga(library.data), [library.data]);
  const sharp = dressing && sharpCoverOf(dressing);
  /** A sharp cover that did not load (one from AniList, offline): the manga's own is shown instead. */
  const [brokenCover, setBrokenCover] = useState<string | null>(null);
  const cover = dressing && sharp === brokenCover ? coverOf(dressing) : sharp;
  // Always the sharp one, so that a fallback that fails too does not bring it back.
  const onCoverError = useCallback(() => setBrokenCover(sharp), [sharp]);
  const pending = !startsWithArt && library.isPending;
  /** A strip of art, of a page that does not start with one, is showing behind the bar. */
  const [overStrip, setOverStrip] = useState(false);
  const pageArt = useMemo(
    () => ({ cover, pending, onCoverError, setOverArt: setOverStrip }),
    [cover, pending, onCoverError],
  );

  return (
    <div className="min-h-dvh">
      <ScrollRestoration />

      {/* Words cut out of whatever is behind them, like the headlines: from the top corner on a
          computer, along the bottom edge on a phone. */}
      <nav
        aria-label="Navegación principal"
        className={`fixed inset-x-0 bottom-0 z-20 grid h-[calc(3.75rem+env(safe-area-inset-bottom))] grid-cols-5 border-t border-line bg-ground px-2 pb-[env(safe-area-inset-bottom)] sm:top-0 sm:bottom-auto sm:flex sm:h-(--stick-top) sm:gap-7 sm:border-0 sm:ps-(--edge-start) sm:pe-7 sm:pt-[env(safe-area-inset-top)] sm:pb-0 ${startsWithArt || overStrip ? 'sm:right-auto' : ''}`}
      >
        {MAIN_ITEMS.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.to === '/'} className={({ isActive }) => itemClass(isActive)}>
            {item.label}
          </NavLink>
        ))}
        <button type="button" onClick={() => setSearch('')} className={itemClass(false)}>
          Buscar
        </button>
        {canDownload && (
          <NavLink to={DOWNLOADS.to} className={({ isActive }) => `${itemClass(isActive)} max-sm:hidden`}>
            {DOWNLOADS.label}
            {queueCount > 0 && <Badge>{queueCount}</Badge>}
          </NavLink>
        )}
        <button type="button" onClick={() => setMenuOpen(true)} className={itemClass(inOthers)}>
          Más
          {queueCount > 0 && !inDownloads && (
            <span className="absolute top-2.5 right-2 size-2 bg-obi sm:hidden" />
          )}
        </button>
      </nav>

      <main className="ps-(--edge-start) pe-(--edge-end) pt-(--page-top) pb-[calc(8rem+env(safe-area-inset-bottom))] sm:pb-24">
        <PageArtContext value={pageArt}>
          <Outlet />
        </PageArtContext>
      </main>

      {search !== null && <SearchOverlay initial={search} onClose={() => setSearch(null)} />}
      {menuOpen && (
        <IndexPanel note={serverLabel} onClose={() => setMenuOpen(false)}>
          {(canDownload ? [DOWNLOADS, ...others] : others).map((item) => (
            <li key={item.to} className={item === DOWNLOADS ? 'sm:hidden' : ''}>
              <IndexLink to={item.to} onClick={() => setMenuOpen(false)}>
                {item.label}
                {item === DOWNLOADS && queueCount > 0 && <Badge>{queueCount}</Badge>}
              </IndexLink>
            </li>
          ))}
          {hasSession && (
            <li>
              <IndexButton
                onClick={() => {
                  setMenuOpen(false);
                  setAccountOpen(true);
                }}
              >
                Mi cuenta
              </IndexButton>
            </li>
          )}
        </IndexPanel>
      )}
      {accountOpen && <AccountDialog onClose={() => setAccountOpen(false)} />}
    </div>
  );
}

function itemClass(active: boolean): string {
  return `title relative flex min-w-0 items-center justify-center gap-2 border-y-4 border-transparent text-[1.375rem] transition-colors duration-150 sm:text-[1.75rem] ${
    active ? 'max-sm:border-t-fg sm:border-b-fg text-fg' : 'text-fg/65 hover:text-obi'
  }`;
}

function Badge({ children }: { children: ReactNode }) {
  return <span className="bg-obi px-1.5 font-sans text-xs leading-5 tracking-normal font-bold text-ground tabular-nums">{children}</span>;
}

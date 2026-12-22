import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useCallback, useState } from 'react';
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { Dialog } from '../components/dialog';
import { AccountDialog } from '../features/auth/account-dialog';
import { downloadStatusQueryOptions } from '../features/downloads/download-queries';
import { SearchOverlay } from '../features/search/search-overlay';
import { useTypeToSearch } from '../features/search/use-type-to-search';
import { AboutServerDocument } from '../graphql/generated/graphql';
import { useAuthStore } from '../lib/auth';
import { execute } from '../lib/graphql-client';
import { queryKeys } from '../lib/query-keys';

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
/** Inside «Más»; on phones, downloads too. */
const OTHER_ITEMS: readonly NavItem[] = [
  { to: '/history', label: 'Historial' },
  { to: '/tracking', label: 'Seguimiento' },
  { to: '/extensions', label: 'Extensiones' },
];

export function AppLayout() {
  const [accountOpen, setAccountOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  /** What the search starts with; null when it is closed. */
  const [search, setSearch] = useState<string | null>(null);
  useTypeToSearch(useCallback((letter: string) => setSearch(letter), []));

  const { pathname } = useLocation();
  const hasSession = useAuthStore((state) => state.accessToken !== null);
  const downloads = useQuery(downloadStatusQueryOptions());
  const queueCount = downloads.data?.queue.length ?? 0;
  const about = useQuery({
    queryKey: queryKeys.aboutServer,
    queryFn: ({ signal }) => execute(AboutServerDocument, undefined, { signal }),
    staleTime: Infinity,
  });
  const serverLabel = about.isError
    ? 'Sin conexión con Suwayomi'
    : about.data && `${about.data.aboutServer.name} ${about.data.aboutServer.version}`;
  const inOthers = OTHER_ITEMS.some((item) => pathname.startsWith(item.to));
  const inDownloads = pathname.startsWith(DOWNLOADS.to);
  /** These start with an illustration: the bar only takes a corner of it. */
  const overArt = pathname === '/' || pathname.startsWith('/manga/');

  return (
    <div className="min-h-dvh">
      <ScrollRestoration />

      {/* Words cut out of whatever is behind them, like the headlines: from the top corner on a
          computer, along the bottom edge on a phone. */}
      <nav
        aria-label="Navegación principal"
        className={`fixed inset-x-0 bottom-0 z-20 grid h-[calc(3.75rem+env(safe-area-inset-bottom))] grid-cols-5 border-t border-line bg-ground px-2 pb-[env(safe-area-inset-bottom)] sm:top-0 sm:bottom-auto sm:flex sm:h-(--stick-top) sm:gap-7 sm:border-0 sm:ps-(--edge-start) sm:pe-7 sm:pt-[env(safe-area-inset-top)] sm:pb-0 ${overArt ? 'sm:right-auto' : ''}`}
      >
        {MAIN_ITEMS.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.to === '/'} className={({ isActive }) => itemClass(isActive)}>
            {item.label}
          </NavLink>
        ))}
        <button type="button" onClick={() => setSearch('')} className={itemClass(false)}>
          Buscar
        </button>
        <NavLink to={DOWNLOADS.to} className={({ isActive }) => `${itemClass(isActive)} max-sm:hidden`}>
          {DOWNLOADS.label}
          {queueCount > 0 && <Badge>{queueCount}</Badge>}
        </NavLink>
        <button type="button" onClick={() => setMenuOpen(true)} className={itemClass(inOthers)}>
          Más
          {queueCount > 0 && !inDownloads && (
            <span className="absolute top-2.5 right-2 size-2 bg-obi sm:hidden" />
          )}
        </button>
      </nav>

      <main className="ps-(--edge-start) pe-(--edge-end) pt-(--page-top) pb-[calc(8rem+env(safe-area-inset-bottom))] sm:pb-24">
        <Outlet />
      </main>

      {search !== null && <SearchOverlay initial={search} onClose={() => setSearch(null)} />}
      {menuOpen && (
        <Dialog title="Más" onClose={() => setMenuOpen(false)}>
          <ul>
            {[DOWNLOADS, ...OTHER_ITEMS].map((item) => (
              <li key={item.to} className={`border-t border-line ${item === DOWNLOADS ? 'sm:hidden' : ''}`}>
                <Link to={item.to} onClick={() => setMenuOpen(false)} className={MENU_ROW}>
                  {item.label}
                  {item === DOWNLOADS && queueCount > 0 && <Badge>{queueCount}</Badge>}
                </Link>
              </li>
            ))}
            {hasSession && (
              <li className="border-t border-line">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setAccountOpen(true);
                  }}
                  className={MENU_ROW}
                >
                  Mi cuenta
                </button>
              </li>
            )}
          </ul>
          {serverLabel && <p className="border-t border-line pt-4 text-xs text-faint">{serverLabel}</p>}
        </Dialog>
      )}
      {accountOpen && <AccountDialog onClose={() => setAccountOpen(false)} />}
    </div>
  );
}

const MENU_ROW = 'flex h-14 w-full items-center gap-3 text-left text-lg font-bold transition-colors hover:text-obi';

function itemClass(active: boolean): string {
  return `title relative flex min-w-0 items-center justify-center gap-2 border-y-4 border-transparent text-[1.375rem] transition-colors duration-150 sm:text-[1.75rem] ${
    active ? 'max-sm:border-t-fg sm:border-b-fg text-fg' : 'text-fg/65 hover:text-obi'
  }`;
}

function Badge({ children }: { children: ReactNode }) {
  return <span className="bg-obi px-1.5 font-sans text-xs leading-5 tracking-normal font-bold text-ground tabular-nums">{children}</span>;
}

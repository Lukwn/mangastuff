import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Link, NavLink, Outlet, ScrollRestoration, useLocation, useNavigate } from 'react-router';
import { FilterInput } from '../components/controls';
import { Dialog } from '../components/dialog';
import { Icon, type IconName } from '../components/icon';
import { AccountDialog } from '../features/auth/account-dialog';
import { downloadStatusQueryOptions } from '../features/downloads/download-queries';
import { AboutServerDocument } from '../graphql/generated/graphql';
import { useAuthStore } from '../lib/auth';
import { execute } from '../lib/graphql-client';
import { queryKeys } from '../lib/query-keys';

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
}

const MAIN_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Inicio', icon: 'home' },
  { to: '/library', label: 'Biblioteca', icon: 'library' },
  { to: '/browse', label: 'Explorar', icon: 'compass' },
];
const DOWNLOADS: NavItem = { to: '/downloads', label: 'Descargas', icon: 'download' };
const OTHER_ITEMS: readonly NavItem[] = [
  { to: '/history', label: 'Historial', icon: 'history' },
  { to: '/tracking', label: 'Seguimiento', icon: 'tracking' },
  { to: '/extensions', label: 'Extensiones', icon: 'puzzle' },
];

export function AppLayout() {
  const [accountOpen, setAccountOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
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
  const inMenu = OTHER_ITEMS.some((item) => pathname.startsWith(item.to));

  return (
    <div className="min-h-dvh sm:pl-20 lg:pl-60">
      <ScrollRestoration />

      <aside className="no-scrollbar fixed inset-y-0 left-0 z-20 hidden w-20 flex-col overflow-y-auto border-r border-line bg-ground px-2 pt-[calc(1rem+env(safe-area-inset-top))] pb-4 sm:flex lg:w-60 lg:px-3">
        <Link to="/" className="mb-4 flex h-11 items-center justify-center gap-3 rounded-lg lg:justify-start lg:px-2">
          <img src="/icon.svg" alt="" className="size-9" />
          <span className="hidden text-xl font-extrabold tracking-tight lg:block">Lector</span>
        </Link>
        <SidebarSearch />
        <nav aria-label="Navegación principal" className="flex flex-col gap-1">
          {MAIN_ITEMS.map((item) => (
            <SidebarLink key={item.to} item={item} />
          ))}
          <hr className="mx-3 my-2 border-line" />
          <SidebarLink item={DOWNLOADS} badge={queueCount} />
          {OTHER_ITEMS.map((item) => (
            <SidebarLink key={item.to} item={item} />
          ))}
        </nav>
        <div className="mt-auto pt-4">
          {hasSession && (
            <button type="button" onClick={() => setAccountOpen(true)} className={`w-full ${sidebarItemClass(false)}`}>
              <Icon name="user" />
              Mi cuenta
            </button>
          )}
          {serverLabel && <p className="hidden px-3 pt-3 text-[0.6875rem] text-faint lg:block">{serverLabel}</p>}
        </div>
      </aside>

      <main className="mx-auto w-full max-w-[112rem] px-[var(--gutter)] pt-[calc(1.25rem+env(safe-area-inset-top))] pb-[calc(6rem+env(safe-area-inset-bottom))] sm:pt-8 sm:pb-16">
        <Outlet />
      </main>

      <nav
        aria-label="Navegación principal"
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-line bg-ground/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg sm:hidden"
      >
        {[...MAIN_ITEMS, DOWNLOADS].map((item) => (
          <NavLink key={item.to} to={item.to} end={item.to === '/'} className={({ isActive }) => tabClass(isActive)}>
            {({ isActive }) => (
              <TabContent icon={item.icon} active={isActive} badge={item === DOWNLOADS ? queueCount : 0}>
                {item.label}
              </TabContent>
            )}
          </NavLink>
        ))}
        <button type="button" onClick={() => setMenuOpen(true)} className={tabClass(inMenu)}>
          <TabContent icon="menu" active={inMenu}>
            Más
          </TabContent>
        </button>
      </nav>

      {menuOpen && (
        <Dialog title="Más" onClose={() => setMenuOpen(false)}>
          <ul className="-mx-2">
            {OTHER_ITEMS.map((item) => (
              <li key={item.to}>
                <Link to={item.to} onClick={() => setMenuOpen(false)} className={MENU_ROW}>
                  <Icon name={item.icon} className="size-5.5 text-accent-text" />
                  {item.label}
                </Link>
              </li>
            ))}
            {hasSession && (
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setAccountOpen(true);
                  }}
                  className={MENU_ROW}
                >
                  <Icon name="user" className="size-5.5 text-accent-text" />
                  Mi cuenta
                </button>
              </li>
            )}
          </ul>
          {serverLabel && <p className="pt-3 text-xs text-faint">{serverLabel}</p>}
        </Dialog>
      )}
      {accountOpen && <AccountDialog onClose={() => setAccountOpen(false)} />}
    </div>
  );
}

const MENU_ROW =
  'flex h-13 w-full items-center gap-4 rounded-xl px-2 text-left text-base font-semibold transition-colors active:bg-raised';

function sidebarItemClass(active: boolean): string {
  return `relative flex flex-col items-center justify-center gap-1 rounded-[0.625rem] py-2.5 text-[0.6875rem] font-semibold transition-colors duration-150 lg:h-11 lg:flex-row lg:justify-start lg:gap-3.5 lg:px-3 lg:py-0 lg:text-sm ${
    active ? 'bg-raised text-fg [&>svg]:text-accent-text' : 'text-muted hover:bg-surface hover:text-fg'
  }`;
}

function SidebarLink({ item, badge = 0 }: { item: NavItem; badge?: number }) {
  return (
    <NavLink to={item.to} end={item.to === '/'} className={({ isActive }) => sidebarItemClass(isActive)}>
      <Icon name={item.icon} />
      {item.label}
      {badge > 0 && (
        <span className="absolute top-1.5 right-3 rounded-full bg-obi px-1.5 text-[0.6875rem] font-bold text-ground tabular-nums lg:static lg:ml-auto">
          {badge}
        </span>
      )}
    </NavLink>
  );
}

/** Wide screens only: elsewhere Inicio and Explorar have their own search box. */
function SidebarSearch() {
  const navigate = useNavigate();
  const [value, setValue] = useState('');
  return (
    <form
      role="search"
      className="mb-4 hidden lg:block"
      onSubmit={(event) => {
        event.preventDefault();
        const query = value.trim();
        if (query) void navigate(`/browse/search?q=${encodeURIComponent(query)}`);
      }}
    >
      <FilterInput placeholder="Buscar manga" value={value} onChange={(event) => setValue(event.target.value)} />
    </form>
  );
}

function tabClass(active: boolean): string {
  return `flex min-h-15 min-w-0 flex-col items-center justify-center gap-1 text-[0.6875rem] font-semibold transition-colors ${
    active ? 'text-fg' : 'text-faint active:text-soft'
  }`;
}

function TabContent({
  icon,
  active,
  badge = 0,
  children,
}: {
  icon: IconName;
  active: boolean;
  badge?: number;
  children: ReactNode;
}) {
  return (
    <>
      <span
        className={`relative flex h-7 w-13 items-center justify-center rounded-full transition-colors duration-200 ${
          active ? 'bg-accent/30 text-accent-text' : ''
        }`}
      >
        <Icon name={icon} className="size-5.5" />
        {badge > 0 && (
          <span className="absolute -top-1 right-1 rounded-full bg-obi px-1.25 text-[0.625rem] font-bold text-ground tabular-nums">
            {badge}
          </span>
        )}
      </span>
      <span className="truncate">{children}</span>
    </>
  );
}

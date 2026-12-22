import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Link, NavLink, Outlet, ScrollRestoration, useLocation, useNavigate } from 'react-router';
import { Ambient } from '../components/ambient';
import { FilterInput } from '../components/controls';
import { Dialog } from '../components/dialog';
import { Icon, type IconName } from '../components/icon';
import { AccountDialog } from '../features/auth/account-dialog';
import { downloadStatusQueryOptions } from '../features/downloads/download-queries';
import { AboutServerDocument } from '../graphql/generated/graphql';
import { useAuthStore } from '../lib/auth';
import { execute } from '../lib/graphql-client';
import { liquidGlass } from '../lib/liquid-glass';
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

/** The phone's bar: these and «Más». */
const TABS: readonly NavItem[] = [...MAIN_ITEMS, DOWNLOADS];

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
  const activeTab = inMenu
    ? TABS.length
    : TABS.findIndex((item) => (item.to === '/' ? pathname === '/' : pathname.startsWith(item.to)));

  return (
    <div className="min-h-dvh">
      <ScrollRestoration />
      <Ambient />

      <aside
        ref={liquidGlass}
        className="glass fixed top-[calc(0.75rem+env(safe-area-inset-top))] bottom-3 left-3 z-20 hidden w-20 rounded-[1.75rem] sm:block lg:w-60"
      >
        <div className="no-scrollbar flex h-full flex-col overflow-y-auto rounded-[inherit] px-2 py-4 lg:px-3">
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
            {serverLabel && <p className="hidden px-3 pt-3 text-[0.6875rem] text-muted lg:block">{serverLabel}</p>}
          </div>
        </div>
      </aside>

      <main className="ps-(--edge-start) pe-(--edge-end) pt-[calc(1.25rem+env(safe-area-inset-top))] pb-[calc(7.5rem+env(safe-area-inset-bottom))] sm:pt-8 sm:pb-16">
        <Outlet />
      </main>

      <nav
        aria-label="Navegación principal"
        ref={liquidGlass}
        className="glass fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 grid grid-cols-5 rounded-full px-1.5 sm:hidden"
      >
        {/* Slides from one tab to the next instead of jumping. */}
        <span
          aria-hidden="true"
          className={`absolute inset-y-1.5 left-1.5 w-[calc((100%-0.75rem)/5)] rounded-full bg-white/14 shadow-rim transition-[translate,opacity] duration-450 ease-spring ${activeTab < 0 ? 'opacity-0' : ''}`}
          style={{ translate: `${Math.max(activeTab, 0) * 100}%` }}
        />
        {TABS.map((item) => (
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
  return `relative flex flex-col items-center justify-center gap-1 rounded-2xl py-2.5 text-[0.6875rem] font-semibold transition-colors duration-150 lg:h-11 lg:flex-row lg:justify-start lg:gap-3.5 lg:px-3 lg:py-0 lg:text-sm ${
    active ? 'bg-white/14 text-fg shadow-rim [&>svg]:text-accent-text' : 'text-soft hover:bg-white/8 hover:text-fg'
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
  return `relative flex min-h-16 min-w-0 flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-semibold transition-colors ${
    active ? 'text-fg' : 'text-soft'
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
        className={`relative flex h-7 w-13 items-center justify-center transition-colors duration-200 ${active ? 'text-accent-text' : ''}`}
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

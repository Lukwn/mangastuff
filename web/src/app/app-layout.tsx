import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { NavLink, Outlet } from 'react-router';
import { AboutServerDocument } from '../graphql/generated/graphql';
import { useAuthStore } from '../lib/auth';
import { execute } from '../lib/graphql-client';
import { queryKeys } from '../lib/query-keys';

interface NavItem {
  to: string;
  label: string;
  end: boolean;
  icon: ReactNode;
}

const ICON_CLASS = 'size-5 shrink-0';

const NAV_ITEMS: readonly NavItem[] = [
  {
    to: '/',
    label: 'Inicio',
    end: true,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={ICON_CLASS}>
        <path d="M3 10.5 12 3l9 7.5" />
        <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
        <path d="M9.5 21v-6h5v6" />
      </svg>
    ),
  },
  {
    to: '/library',
    label: 'Biblioteca',
    end: false,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={ICON_CLASS}>
        <path d="M4 19.5V4.5A1.5 1.5 0 0 1 5.5 3H9a1.5 1.5 0 0 1 1.5 1.5v15" />
        <path d="M10.5 6.5A1.5 1.5 0 0 1 12 5h2.5A1.5 1.5 0 0 1 16 6.5v13" />
        <path d="m16.5 5.5 3.6 13.5" />
        <path d="M3 19.5h18" />
      </svg>
    ),
  },
  {
    to: '/browse',
    label: 'Explorar',
    end: false,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={ICON_CLASS}>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
    ),
  },
  {
    to: '/extensions',
    label: 'Extensiones',
    end: false,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={ICON_CLASS}>
        <path d="M14.5 3.5a2 2 0 1 1 4 0V6h2a1 1 0 0 1 1 1v4h-2a2 2 0 1 0 0 4h2v4a1 1 0 0 1-1 1h-4v-2a2 2 0 1 0-4 0v2H6a1 1 0 0 1-1-1v-4h2a2 2 0 1 0 0-4H5V7a1 1 0 0 1 1-1h8.5V3.5Z" />
      </svg>
    ),
  },
];

export function AppLayout() {
  const queryClient = useQueryClient();
  const accessToken = useAuthStore((state) => state.accessToken);
  const clearAuth = useAuthStore((state) => state.clearAuth);
  const setAuthRequired = useAuthStore((state) => state.setAuthRequired);
  const about = useQuery({
    queryKey: queryKeys.aboutServer,
    queryFn: ({ signal }) => execute(AboutServerDocument, undefined, { signal }),
    staleTime: Infinity,
  });

  return (
    <div className="flex min-h-dvh flex-col">
      <header
        className="sticky top-0 z-10 hidden border-b border-neutral-800 bg-black/90 backdrop-blur sm:block"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <nav className="mx-auto flex max-w-6xl items-center gap-1 px-4 py-2">
          <span className="mr-4 font-semibold tracking-tight">Lector</span>
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `rounded-md px-3 py-1.5 text-sm transition-colors ${
                  isActive ? 'bg-neutral-800 text-white' : 'text-neutral-400 hover:text-white'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-6 sm:pt-6">
        <Outlet />
      </main>

      <footer className="px-4 pt-3 pb-[calc(5rem+env(safe-area-inset-bottom))] text-center text-xs text-neutral-600 sm:pb-3">
        {about.isSuccess && `${about.data.aboutServer.name} ${about.data.aboutServer.version}`}
        {about.isError && 'Sin conexión con Suwayomi'}
        {accessToken !== null && (
          <>
            <span className="mx-2 text-neutral-800" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              onClick={() => {
                clearAuth();
                queryClient.clear();
                setAuthRequired(true);
              }}
              className="underline hover:text-neutral-300"
            >
              Cerrar sesión
            </button>
          </>
        )}
      </footer>

      <nav
        aria-label="Navegación principal"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-neutral-800/90 bg-black/92 backdrop-blur sm:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="grid grid-cols-4">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex min-h-14 flex-col items-center justify-center gap-1 px-1 py-1.5 text-[11px] font-medium transition-colors ${
                  isActive ? 'text-white' : 'text-neutral-400 active:text-neutral-200'
                }`
              }
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}

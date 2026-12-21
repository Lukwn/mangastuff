import { useQuery } from '@tanstack/react-query';
import { NavLink, Outlet } from 'react-router';
import { AboutServerDocument } from '../graphql/generated/graphql';
import { execute } from '../lib/graphql-client';
import { queryKeys } from '../lib/query-keys';

const NAV_ITEMS = [
  { to: '/', label: 'Inicio', end: true },
  { to: '/library', label: 'Biblioteca', end: false },
  { to: '/browse', label: 'Explorar', end: false },
  { to: '/extensions', label: 'Extensiones', end: false },
] as const;

export function AppLayout() {
  const about = useQuery({
    queryKey: queryKeys.aboutServer,
    queryFn: ({ signal }) => execute(AboutServerDocument, undefined, { signal }),
    staleTime: Infinity,
  });

  return (
    <div className="flex min-h-dvh flex-col">
      <header
        className="sticky top-0 z-10 border-b border-neutral-800 bg-black/90 backdrop-blur"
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

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        <Outlet />
      </main>

      <footer
        className="px-4 py-3 text-center text-xs text-neutral-600"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        {about.isSuccess && `${about.data.aboutServer.name} ${about.data.aboutServer.version}`}
        {about.isError && 'Sin conexión con Suwayomi'}
      </footer>
    </div>
  );
}

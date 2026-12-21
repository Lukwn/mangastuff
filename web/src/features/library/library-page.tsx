import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { queryKeys } from '../../lib/query-keys';
import { downloadStatusQueryOptions } from '../downloads/download-queries';
import {
  categoriesQueryOptions,
  libraryMangasQueryOptions,
  libraryUpdateStatusQueryOptions,
  useStopLibraryUpdate,
  useUpdateLibrary,
} from './library-queries';
import { useLibrarySettings } from './library-settings';
import { type LibrarySortBy, type LibraryTab, buildTabs, selectMangas } from './library-utils';
import { ManageCategoriesDialog } from './manage-categories-dialog';
import { MangaCard } from './manga-card';

const CATEGORY_PARAM = 'categoria';

const SORT_OPTIONS: { value: LibrarySortBy; label: string }[] = [
  { value: 'title', label: 'Alfabético' },
  { value: 'lastRead', label: 'Última lectura' },
  { value: 'latestUpload', label: 'Último capítulo' },
  { value: 'dateAdded', label: 'Fecha de añadido' },
  { value: 'unread', label: 'Sin leer' },
];

const GRID =
  'grid grid-cols-3 gap-x-2.5 gap-y-4 sm:grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] sm:gap-x-3 sm:gap-y-5';

export function LibraryPage() {
  const queryClient = useQueryClient();
  const categories = useQuery(categoriesQueryOptions());
  const mangas = useQuery(libraryMangasQueryOptions());
  const updateStatus = useQuery(libraryUpdateStatusQueryOptions());
  const downloadStatus = useQuery(downloadStatusQueryOptions());
  const queueCount = downloadStatus.data?.queue.length ?? 0;
  const updateLibrary = useUpdateLibrary();
  const stopUpdate = useStopLibraryUpdate();
  const settings = useLibrarySettings();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [manageCategoriesOpen, setManageCategoriesOpen] = useState(false);
  const deferredSearch = useDeferredValue(search);

  const isUpdating = updateStatus.data?.isRunning ?? false;
  const totalJobs = updateStatus.data?.totalJobs ?? 0;
  const finishedJobs = updateStatus.data?.finishedJobs ?? 0;
  const wasRunning = useRef(false);
  useEffect(() => {
    if (wasRunning.current && !isUpdating) {
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.libraryMangas }),
        queryClient.invalidateQueries({ queryKey: queryKeys.categories }),
        queryClient.invalidateQueries({ queryKey: queryKeys.mangaRoot }),
        queryClient.invalidateQueries({ queryKey: queryKeys.mangaChaptersRoot }),
      ]);
    }
    wasRunning.current = isUpdating;
  }, [isUpdating, queryClient]);

  const tabs = useMemo(
    () => (categories.data && mangas.data ? buildTabs(categories.data, mangas.data) : []),
    [categories.data, mangas.data],
  );
  const requestedId = Number(searchParams.get(CATEGORY_PARAM));
  const activeTab = tabs.find((tab) => tab.id === requestedId) ?? tabs[0];

  const visible = useMemo(
    () =>
      mangas.data && activeTab
        ? selectMangas(mangas.data, {
            categoryId: activeTab.id,
            search: deferredSearch,
            unreadOnly: settings.unreadOnly,
            sortBy: settings.sortBy,
            descending: settings.descending,
          })
        : [],
    [mangas.data, activeTab, deferredSearch, settings.unreadOnly, settings.sortBy, settings.descending],
  );

  const selectTab = (tab: LibraryTab) =>
    setSearchParams(
      (params) => {
        params.set(CATEGORY_PARAM, String(tab.id));
        return params;
      },
      { replace: true },
    );

  const failed = categories.error ?? mangas.error;
  const updateError = updateLibrary.error ?? stopUpdate.error;
  const filtering = search.trim() !== '' || settings.unreadOnly;
  const updatingLabel =
    totalJobs > 0 ? `Actualizando (${finishedJobs}/${totalJobs})…` : 'Actualizando…';

  return (
    <section className="space-y-5">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="mr-auto text-2xl font-semibold tracking-tight">
            Biblioteca
            {mangas.data && <span className="ml-2 text-base font-normal text-neutral-500">{mangas.data.length}</span>}
          </h1>
          {isUpdating ? (
            <>
              <span className="px-2 py-1.5 text-sm text-neutral-400 tabular-nums">{updatingLabel}</span>
              <button
                type="button"
                disabled={stopUpdate.isPending}
                onClick={() => stopUpdate.mutate()}
                className="rounded-md border border-neutral-800 px-3 py-1.5 text-sm text-neutral-300 hover:text-white disabled:opacity-50"
              >
                {stopUpdate.isPending ? 'Deteniendo…' : 'Detener'}
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={!mangas.data || mangas.data.length === 0 || updateLibrary.isPending}
              onClick={() => updateLibrary.mutate(undefined)}
              className="rounded-md border border-neutral-800 px-3 py-1.5 text-sm text-neutral-300 hover:text-white disabled:opacity-50"
            >
              {updateLibrary.isPending ? 'Actualizando…' : 'Actualizar'}
            </button>
          )}
          <Link
            to="/downloads"
            className="inline-flex items-center gap-1.5 rounded-md border border-neutral-800 px-3 py-1.5 text-sm text-neutral-300 hover:text-white"
          >
            <span>Descargas</span>
            {queueCount > 0 && (
              <span className="rounded-full bg-neutral-100 px-1.5 text-[11px] font-semibold text-black tabular-nums">
                {queueCount}
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setManageCategoriesOpen(true)}
            className="rounded-md border border-neutral-800 px-3 py-1.5 text-sm text-neutral-300 hover:text-white"
          >
            Categorías
          </button>
        </div>

        {updateError && (
          <p role="alert" className="text-sm text-red-400">
            No se pudo actualizar la biblioteca: {updateError.message}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar en la biblioteca"
            aria-label="Buscar en la biblioteca"
            className="w-full rounded-md border border-neutral-800 bg-neutral-950 px-3 py-1.5 text-sm placeholder:text-neutral-600 focus:border-neutral-500 focus:outline-none sm:mr-auto sm:w-64"
          />
          <div className="flex min-w-0 flex-1 items-center gap-1 sm:flex-none">
            <select
              value={settings.sortBy}
              onChange={(event) => settings.setSortBy(event.target.value as LibrarySortBy)}
              aria-label="Ordenar por"
              className="min-w-0 flex-1 rounded-md border border-neutral-800 bg-neutral-950 px-2 py-1.5 text-sm sm:flex-none"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={settings.toggleDescending}
              aria-label={settings.descending ? 'Orden descendente' : 'Orden ascendente'}
              title={settings.descending ? 'Descendente' : 'Ascendente'}
              className="rounded-md border border-neutral-800 px-2.5 py-1.5 text-sm text-neutral-300 hover:text-white"
            >
              {settings.descending ? '↓' : '↑'}
            </button>
          </div>
          <button
            type="button"
            aria-pressed={settings.unreadOnly}
            onClick={() => settings.setUnreadOnly(!settings.unreadOnly)}
            className={`rounded-md border px-3 py-1.5 text-sm transition-colors ${
              settings.unreadOnly
                ? 'border-neutral-200 bg-neutral-100 text-black'
                : 'border-neutral-800 text-neutral-300 hover:text-white'
            }`}
          >
            Sin leer
          </button>
        </div>
      </div>

      {tabs.length > 1 && (
        <div role="tablist" aria-label="Categorías" className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto border-b border-neutral-900 px-4">
          {tabs.map((tab) => {
            const selected = tab.id === activeTab?.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => selectTab(tab)}
                className={`-mb-px shrink-0 border-b-2 px-3 py-2.5 text-sm whitespace-nowrap transition-colors ${
                  selected ? 'border-neutral-100 text-white' : 'border-transparent text-neutral-500 hover:text-neutral-200'
                }`}
              >
                {tab.name}
                <span className="ml-1.5 text-xs text-neutral-500 tabular-nums">{tab.count}</span>
              </button>
            );
          })}
        </div>
      )}

      {failed ? (
        <Message>
          <p>No se pudo cargar la biblioteca.</p>
          <p className="text-xs text-neutral-600">{failed.message}</p>
          <button
            type="button"
            onClick={() => {
              void categories.refetch();
              void mangas.refetch();
            }}
            className="rounded-md bg-neutral-800 px-4 py-2 text-neutral-100 hover:bg-neutral-700"
          >
            Reintentar
          </button>
        </Message>
      ) : !mangas.data || !categories.data ? (
        <div className={GRID} aria-busy="true" aria-label="Cargando biblioteca">
          {Array.from({ length: 12 }, (_, index) => (
            <div key={index} className="space-y-2">
              <div className="aspect-[2/3] animate-pulse rounded-lg bg-neutral-900" />
              <div className="h-3 w-3/4 animate-pulse rounded bg-neutral-900" />
            </div>
          ))}
        </div>
      ) : mangas.data.length === 0 ? (
        <Message>
          <p>Tu biblioteca está vacía.</p>
          <Link to="/browse" className="rounded-md bg-neutral-100 px-4 py-2 font-medium text-black hover:bg-white">
            Explorar fuentes
          </Link>
        </Message>
      ) : visible.length === 0 ? (
        <Message>
          <p>{filtering ? 'Ningún manga coincide con el filtro.' : 'No hay mangas en esta categoría.'}</p>
          {filtering && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                settings.setUnreadOnly(false);
              }}
              className="rounded-md bg-neutral-800 px-4 py-2 text-neutral-100 hover:bg-neutral-700"
            >
              Quitar filtros
            </button>
          )}
        </Message>
      ) : (
        <div role="tabpanel" aria-label={activeTab?.name} className={GRID}>
          {visible.map((manga) => (
            <MangaCard key={manga.id} manga={manga} />
          ))}
        </div>
      )}

      {manageCategoriesOpen && (
        <ManageCategoriesDialog open onClose={() => setManageCategoriesOpen(false)} />
      )}
    </section>
  );
}

function Message({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 py-16 text-center text-sm text-neutral-400">{children}</div>
  );
}

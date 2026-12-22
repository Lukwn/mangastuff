import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { FilterInput } from '../../components/controls';
import { CoverGridSkeleton, EmptyState, ErrorBanner, Spinner } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { PageHeader } from '../../components/page-header';
import { COVER_GRID, buttonClass, chipClass, iconButtonClass } from '../../components/styles';
import { liquidGlass } from '../../lib/liquid-glass';
import { queryKeys } from '../../lib/query-keys';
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

export function LibraryPage() {
  const queryClient = useQueryClient();
  const categories = useQuery(categoriesQueryOptions());
  const mangas = useQuery(libraryMangasQueryOptions());
  const updateStatus = useQuery(libraryUpdateStatusQueryOptions());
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
      { replace: true, preventScrollReset: true },
    );

  const failed = categories.error ?? mangas.error;
  const updateError = updateLibrary.error ?? stopUpdate.error;
  const filtering = search.trim() !== '' || settings.unreadOnly;
  const updatingLabel =
    totalJobs > 0 ? `Actualizando ${finishedJobs}/${totalJobs}` : 'Actualizando…';

  return (
    <section className="space-y-6">
      <PageHeader
        title="Biblioteca"
        count={mangas.data?.length}
        actions={
          <>
            {isUpdating ? (
              <button
                type="button"
                disabled={stopUpdate.isPending}
                onClick={() => stopUpdate.mutate()}
                className={buttonClass('secondary', 'sm', 'tabular-nums')}
              >
                <Spinner />
                {updatingLabel}
                <span className="text-fg">{stopUpdate.isPending ? 'Deteniendo…' : 'Detener'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={!mangas.data || mangas.data.length === 0 || updateLibrary.isPending}
                onClick={() => updateLibrary.mutate(undefined)}
                className={buttonClass('secondary', 'sm')}
              >
                <Icon name="refresh" className={`size-4 ${updateLibrary.isPending ? 'animate-spin' : ''}`} />
                <span className="max-sm:sr-only">{updateLibrary.isPending ? 'Actualizando…' : 'Actualizar'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setManageCategoriesOpen(true)}
              className={buttonClass('secondary', 'sm')}
            >
              <Icon name="folder" className="size-4" />
              <span className="max-sm:sr-only">Categorías</span>
            </button>
          </>
        }
      />

      {isUpdating && totalJobs > 0 && (
        <div className="h-1 overflow-hidden rounded-full bg-raised" aria-hidden="true">
          <div
            className="h-full rounded-full bg-accent-hover transition-[width] duration-500"
            style={{ width: `${(finishedJobs / totalJobs) * 100}%` }}
          />
        </div>
      )}
      {updateError && <ErrorBanner>No se pudo actualizar la biblioteca: {updateError.message}</ErrorBanner>}

      <div className="flex flex-wrap items-center gap-2">
        <FilterInput
          placeholder="Buscar en la biblioteca"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="w-full sm:mr-auto sm:w-72"
        />
        <button
          type="button"
          aria-pressed={settings.unreadOnly}
          onClick={() => settings.setUnreadOnly(!settings.unreadOnly)}
          className={chipClass(settings.unreadOnly)}
        >
          Sin leer
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-1 sm:flex-none">
          <select
            value={settings.sortBy}
            onChange={(event) => settings.setSortBy(event.target.value as LibrarySortBy)}
            aria-label="Ordenar por"
            className="field select sm:w-44"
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
            className={iconButtonClass('secondary')}
          >
            <Icon name={settings.descending ? 'arrowDown' : 'arrowUp'} className="size-4.5" />
          </button>
        </div>
      </div>

      {tabs.length > 1 && (
        <div
          role="tablist"
          aria-label="Categorías"
          ref={liquidGlass}
          className="glass sticky top-[calc(0.75rem+env(safe-area-inset-top))] z-10 w-fit max-w-full rounded-full"
        >
          <div className="no-scrollbar flex gap-1 overflow-x-auto rounded-[inherit] p-1.5">
            {tabs.map((tab) => {
              const selected = tab.id === activeTab?.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => selectTab(tab)}
                  className={`flex h-9 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-colors ${
                    selected ? 'bg-white/16 text-fg shadow-rim' : 'text-soft hover:bg-white/8 hover:text-fg'
                  }`}
                >
                  {tab.name}
                  <span className="text-xs font-medium tabular-nums opacity-70">{tab.count}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {failed ? (
        <EmptyState icon="alert" title="No se pudo cargar la biblioteca" detail={failed.message}>
          <button
            type="button"
            onClick={() => {
              void categories.refetch();
              void mangas.refetch();
            }}
            className={buttonClass()}
          >
            Reintentar
          </button>
        </EmptyState>
      ) : !mangas.data || !categories.data ? (
        <CoverGridSkeleton label="Cargando biblioteca" />
      ) : mangas.data.length === 0 ? (
        <EmptyState icon="library" title="Tu biblioteca está vacía" detail="Busca un manga en tus fuentes y añádelo.">
          <Link to="/browse" className={buttonClass('primary')}>
            Explorar fuentes
          </Link>
        </EmptyState>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={filtering ? 'search' : 'folder'}
          title={filtering ? 'Ningún manga coincide con el filtro' : 'No hay mangas en esta categoría'}
        >
          {filtering && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                settings.setUnreadOnly(false);
              }}
              className={buttonClass()}
            >
              Quitar filtros
            </button>
          )}
        </EmptyState>
      ) : (
        <div role="tabpanel" aria-label={activeTab?.name} className={COVER_GRID}>
          {visible.map((manga) => (
            <MangaCard key={manga.id} manga={manga} />
          ))}
        </div>
      )}

      {manageCategoriesOpen && <ManageCategoriesDialog onClose={() => setManageCategoriesOpen(false)} />}
    </section>
  );
}

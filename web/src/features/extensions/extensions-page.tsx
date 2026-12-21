import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useMemo, useState } from 'react';
import { useBrowseSettings } from '../browse/browse-settings';
import { LanguageFilter } from '../browse/language-filter';
import { ExtensionRow } from './extension-row';
import {
  extensionStoresQueryOptions,
  extensionsQueryOptions,
  useAutoFetchExtensions,
  useFetchExtensions,
  useIsFetchingExtensions,
  useUpdateExtensions,
} from './extension-queries';
import { useExtensionSettings } from './extension-settings';
import { buildExtensionSections, extensionLanguages } from './extension-utils';
import { StoreList } from './store-list';

/** Extension repositories and extensions: install, update, uninstall. */
export function ExtensionsPage() {
  const extensions = useQuery(extensionsQueryOptions());
  const stores = useQuery(extensionStoresQueryOptions());
  const remote = useFetchExtensions();
  const fetchingIndex = useIsFetchingExtensions();
  const updateAll = useUpdateExtensions();
  const languages = useBrowseSettings((state) => state.languages);
  const { showNsfw, setShowNsfw } = useExtensionSettings();
  const [query, setQuery] = useState('');
  // Filtering ~2000 rows on every keystroke: keep typing responsive.
  const deferredQuery = useDeferredValue(query);

  const hasStores = (stores.data?.length ?? 0) > 0;
  // The repositories panel starts open only when there is none; afterwards it is the
  // user's (adding the first repository must not fold the panel they are using).
  const [reposOpen, setReposOpen] = useState<boolean | null>(null);
  if (reposOpen === null && stores.isSuccess) setReposOpen(!hasStores);
  const { mutate: fetchRemote } = remote;
  useAutoFetchExtensions(hasStores, fetchRemote);

  const allLanguages = useMemo(() => extensionLanguages(extensions.data ?? []), [extensions.data]);
  const sections = useMemo(
    () => buildExtensionSections(extensions.data ?? [], { query: deferredQuery, languages, showNsfw }),
    [extensions.data, deferredQuery, languages, showNsfw],
  );
  const storeBadges = useMemo(
    () =>
      (stores.data?.length ?? 0) > 1 ? new Map(stores.data?.map((store) => [store.indexUrl, store.badgeLabel])) : null,
    [stores.data],
  );
  const pendingUpdates = sections.find((section) => section.id === 'updates')?.extensions ?? [];

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Extensiones</h1>
        {hasStores && (
          <button
            type="button"
            disabled={fetchingIndex}
            onClick={() => fetchRemote()}
            className="rounded-md border border-neutral-800 px-3 py-1.5 text-sm text-neutral-300 hover:text-white disabled:opacity-60"
          >
            {fetchingIndex ? 'Buscando actualizaciones…' : 'Buscar actualizaciones'}
          </button>
        )}
      </div>
      {remote.isError && (
        <p role="alert" className="text-sm text-red-400">
          No se pudieron consultar los repositorios: {remote.error.message}
        </p>
      )}

      <details
        open={reposOpen ?? false}
        onToggle={(event) => setReposOpen(event.currentTarget.open)}
        className="group rounded-lg border border-neutral-900"
      >
        <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm font-medium select-none">
          <span aria-hidden="true" className="text-neutral-500 transition-transform group-open:rotate-90">
            ›
          </span>
          Repositorios
          <span className="font-normal text-neutral-500">{stores.data?.length ?? ''}</span>
        </summary>
        <div className="space-y-3 px-3 pb-3">
          <p className="text-xs text-neutral-500">
            Las extensiones vienen de repositorios de Mihon. Añade la URL de su índice; las extensiones se descargan y
            ejecutan en el servidor de Suwayomi, así que usa solo repositorios de confianza.
          </p>
          {stores.isError ? (
            <p className="text-sm text-red-400">No se pudieron cargar los repositorios: {stores.error.message}</p>
          ) : (
            <StoreList stores={stores.data ?? []} />
          )}
        </div>
      </details>

      {extensions.isPending ? (
        <p className="text-sm text-neutral-500">Cargando extensiones…</p>
      ) : extensions.isError ? (
        <div className="space-y-3 text-sm text-neutral-400">
          <p>No se pudieron cargar las extensiones: {extensions.error.message}</p>
          <button
            type="button"
            onClick={() => void extensions.refetch()}
            className="rounded-md bg-neutral-800 px-4 py-2 text-neutral-100 hover:bg-neutral-700"
          >
            Reintentar
          </button>
        </div>
      ) : extensions.data.length === 0 ? (
        <p className="py-8 text-center text-sm text-neutral-500">
          {hasStores
            ? fetchingIndex
              ? 'Obteniendo la lista de extensiones…'
              : 'Los repositorios no tienen extensiones.'
            : 'Añade un repositorio para ver sus extensiones.'}
        </p>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar extensión"
              aria-label="Buscar extensión"
              className="min-w-0 flex-1 rounded-md border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm placeholder:text-neutral-600 focus:border-neutral-500 focus:outline-none"
            />
            <label className="flex shrink-0 items-center gap-2 text-sm text-neutral-300">
              <input
                type="checkbox"
                checked={showNsfw}
                onChange={(event) => setShowNsfw(event.target.checked)}
                className="accent-neutral-200"
              />
              Mostrar +18
            </label>
          </div>
          <LanguageFilter languages={allLanguages} />

          {sections.length === 0 && <p className="py-8 text-center text-sm text-neutral-500">Sin resultados.</p>}
          {sections.map((section) => (
            <section key={section.id} aria-labelledby={`ext-${section.id}`} className="space-y-1">
              <div className="flex items-center justify-between px-1">
                <h2 id={`ext-${section.id}`} className="text-xs font-medium tracking-wide text-neutral-500 uppercase">
                  {section.title} <span className="font-normal normal-case">({section.extensions.length})</span>
                </h2>
                {section.id === 'updates' && pendingUpdates.length > 1 && (
                  <button
                    type="button"
                    disabled={updateAll.isPending}
                    onClick={() => updateAll.mutate(pendingUpdates.map((extension) => extension.pkgName))}
                    className="text-sm text-neutral-300 hover:text-white disabled:opacity-60"
                  >
                    {updateAll.isPending ? 'Actualizando…' : 'Actualizar todas'}
                  </button>
                )}
              </div>
              <ul className="divide-y divide-neutral-900 rounded-lg border border-neutral-900">
                {section.extensions.map((extension) => (
                  <ExtensionRow
                    key={extension.pkgName}
                    extension={extension}
                    storeBadge={(extension.storeIndexUrl && storeBadges?.get(extension.storeIndexUrl)) || null}
                  />
                ))}
              </ul>
            </section>
          ))}
          {updateAll.isError && (
            <p role="alert" className="text-sm text-red-400">
              No se pudieron actualizar: {updateAll.error.message}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

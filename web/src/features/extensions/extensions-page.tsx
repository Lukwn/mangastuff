import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useMemo, useState } from 'react';
import { Disclosure, FilterInput } from '../../components/controls';
import { EmptyState, ErrorBanner, ErrorText, LoadingText } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { NoPermission } from '../../components/no-permission';
import { PageHeader, SectionTitle } from '../../components/page-header';
import { buttonClass } from '../../components/styles';
import { useCan } from '../../lib/permissions';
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
  if (!useCan('INSTALL_EXTENSIONS')) {
    return <NoPermission detail="Las extensiones las instala quien administra el servidor." />;
  }
  return <Extensions />;
}

function Extensions() {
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
      <PageHeader
        title="Extensiones"
        actions={
          hasStores && (
            <button
              type="button"
              disabled={fetchingIndex}
              onClick={() => fetchRemote()}
              className={buttonClass('secondary', 'sm')}
            >
              <Icon name="refresh" className={`size-4 ${fetchingIndex ? 'animate-spin' : ''}`} />
              {fetchingIndex ? 'Buscando actualizaciones…' : 'Buscar actualizaciones'}
            </button>
          )
        }
      />
      {remote.isError && <ErrorBanner>No se pudieron consultar los repositorios: {remote.error.message}</ErrorBanner>}

      <Disclosure title="Repositorios" count={stores.data?.length} open={reposOpen ?? false} onToggle={setReposOpen}>
        <div className="space-y-4">
          <p className="max-w-[70ch] text-[0.8125rem] leading-relaxed text-muted">
            Las extensiones vienen de repositorios de Mihon. Añade la URL de su índice; las extensiones se descargan y
            ejecutan en el servidor de Suwayomi, así que usa solo repositorios de confianza.
          </p>
          {stores.isError ? (
            <ErrorText>No se pudieron cargar los repositorios: {stores.error.message}</ErrorText>
          ) : (
            <StoreList stores={stores.data ?? []} />
          )}
        </div>
      </Disclosure>

      {extensions.isPending ? (
        <LoadingText>Cargando extensiones…</LoadingText>
      ) : extensions.isError ? (
        <ErrorBanner onRetry={() => void extensions.refetch()}>
          No se pudieron cargar las extensiones: {extensions.error.message}
        </ErrorBanner>
      ) : extensions.data.length === 0 ? (
        <EmptyState
          icon="puzzle"
          title={
            hasStores
              ? fetchingIndex
                ? 'Obteniendo la lista de extensiones…'
                : 'Los repositorios no tienen extensiones'
              : 'Añade un repositorio para ver sus extensiones'
          }
        />
      ) : (
        <div className="space-y-8">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
              <FilterInput
                placeholder="Buscar extensión"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="flex-1 basis-56"
              />
              <label className="flex shrink-0 cursor-pointer items-center gap-3 text-sm font-medium text-soft">
                Mostrar +18
                <input
                  type="checkbox"
                  role="switch"
                  checked={showNsfw}
                  onChange={(event) => setShowNsfw(event.target.checked)}
                  className="switch"
                />
              </label>
            </div>
            <LanguageFilter languages={allLanguages} />
          </div>

          {updateAll.isError && <ErrorBanner>No se pudieron actualizar: {updateAll.error.message}</ErrorBanner>}
          {sections.length === 0 && <EmptyState icon="search" title="Sin resultados" />}
          {sections.map((section) => (
            <section key={section.id} aria-labelledby={`ext-${section.id}`} className="space-y-3">
              <SectionTitle
                id={`ext-${section.id}`}
                action={
                  section.id === 'updates' &&
                  pendingUpdates.length > 1 && (
                    <button
                      type="button"
                      disabled={updateAll.isPending}
                      onClick={() => updateAll.mutate(pendingUpdates.map((extension) => extension.pkgName))}
                      className={buttonClass('primary', 'sm')}
                    >
                      {updateAll.isPending ? 'Actualizando…' : 'Actualizar todas'}
                    </button>
                  )
                }
              >
                {section.title}
                <span className="ml-2 text-sm font-medium text-faint tabular-nums">{section.extensions.length}</span>
              </SectionTitle>
              <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2 lg:gap-3 2xl:grid-cols-3">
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
        </div>
      )}
    </section>
  );
}

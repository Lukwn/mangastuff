import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useDeferredValue, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { FilterInput } from '../../components/controls';
import { EmptyState, ErrorBanner, LoadingText } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { PageHeader, SectionTitle } from '../../components/page-header';
import { buttonClass, iconButtonClass } from '../../components/styles';
import type { SourceItemFragment } from '../../graphql/generated/graphql';
import { normalizeForSearch } from '../library/library-utils';
import { sourcesQueryOptions } from './browse-queries';
import { useBrowseSettings } from './browse-settings';
import { LanguageFilter } from './language-filter';
import { SearchForm } from './search-form';
import { SourceIcon } from './source-icon';
import { availableLanguages, groupSourcesByLanguage, languageLabel } from './source-utils';
import { useCan } from '../../lib/permissions';

/** With this many sources or fewer there is nothing to filter. */
const FILTER_FROM = 1;

/** Explorar: global search box, language filter, pinned sources and installed sources by language. */
export function BrowsePage() {
  const canInstall = useCan('INSTALL_EXTENSIONS');
  const navigate = useNavigate();
  const sources = useQuery(sourcesQueryOptions());
  const settings = useBrowseSettings();
  const [nameFilter, setNameFilter] = useState('');
  const deferredNameFilter = useDeferredValue(nameFilter);

  const normalizedFilter = normalizeForSearch(deferredNameFilter);
  const allSources = useMemo(() => sources.data ?? [], [sources.data]);
  const languages = useMemo(() => availableLanguages(allSources), [allSources]);
  const matchingSources = useMemo(
    () =>
      normalizedFilter === ''
        ? allSources
        : allSources.filter((source) => normalizeForSearch(source.displayName).includes(normalizedFilter)),
    [allSources, normalizedFilter],
  );
  const pinnedSet = useMemo(() => new Set(settings.pinnedSourceIds), [settings.pinnedSourceIds]);
  const pinnedSources = useMemo(
    () =>
      matchingSources
        .filter((source) => pinnedSet.has(source.id))
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [matchingSources, pinnedSet],
  );
  const groups = useMemo(
    () => groupSourcesByLanguage(matchingSources, settings.languages),
    [matchingSources, settings.languages],
  );
  const lastSource = matchingSources.find((source) => source.id === settings.lastSourceId);

  const rowsOf = (list: readonly SourceItemFragment[]) =>
    list.map((source) => (
      <SourceRow
        key={source.id}
        source={source}
        pinned={pinnedSet.has(source.id)}
        onTogglePin={() => settings.togglePinnedSource(source.id)}
      />
    ));

  return (
    <section className="space-y-7">
      <PageHeader title="Explorar" />

      <SearchForm
        initialQuery=""
        placeholder="Buscar en todas las fuentes"
        onSearch={(query) => {
          if (query) void navigate(`/browse/search?q=${encodeURIComponent(query)}`);
        }}
      />

      {sources.isPending ? (
        <LoadingText>Cargando fuentes…</LoadingText>
      ) : sources.isError ? (
        <ErrorBanner onRetry={() => void sources.refetch()}>
          No se pudieron cargar las fuentes: {sources.error.message}
        </ErrorBanner>
      ) : (
        <div className="space-y-8">
          {allSources.length > FILTER_FROM && (
            <div className="space-y-3">
              <FilterInput
                placeholder="Filtrar fuentes por nombre"
                value={nameFilter}
                onChange={(event) => setNameFilter(event.target.value)}
                className="sm:w-80"
              />
              <LanguageFilter languages={languages} />
            </div>
          )}
          {pinnedSources.length > 0 && <SourceGroup title="Fijadas">{rowsOf(pinnedSources)}</SourceGroup>}
          {lastSource && !pinnedSet.has(lastSource.id) && (
            <SourceGroup title="Usada recientemente">{rowsOf([lastSource])}</SourceGroup>
          )}
          {groups.map((group) => (
            <SourceGroup key={group.lang} title={group.label}>
              {rowsOf(group.sources)}
            </SourceGroup>
          ))}
          {groups.length === 0 && normalizedFilter !== '' && (
            <EmptyState icon="search" title={`Ninguna fuente coincide con «${nameFilter}»`} />
          )}
          {allSources.length <= 1 && (
            <EmptyState
              icon="puzzle"
              title="Solo está la fuente local"
              detail={
                canInstall
                  ? 'Cada extensión añade una o varias webs donde buscar y leer.'
                  : 'Cada extensión añade una o varias webs donde buscar y leer. Las instala quien administra el servidor.'
              }
            >
              {canInstall && (
                <Link to="/extensions" className={buttonClass('primary')}>
                  Instalar extensiones
                </Link>
              )}
            </EmptyState>
          )}
        </div>
      )}
    </section>
  );
}

function SourceGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <SectionTitle>{title}</SectionTitle>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] sm:gap-3">{children}</ul>
    </section>
  );
}

function SourceRow({
  source,
  pinned,
  onTogglePin,
}: {
  source: SourceItemFragment;
  pinned: boolean;
  onTogglePin: () => void;
}) {
  return (
    <li
      data-testid="source-row"
      className="flex items-center gap-1 bg-surface pr-2 transition-colors hover:bg-raised"
    >
      <Link to={`/browse/source/${source.id}`} className="flex min-w-0 flex-1 items-center gap-3.5 p-3">
        <SourceIcon name={source.displayName} iconUrl={source.iconUrl} size="size-11" />
        <span className="min-w-0">
          <span className="block truncate text-[0.9375rem] font-semibold">{source.displayName}</span>
          <span className="block text-[0.8125rem] text-muted">
            {languageLabel(source.lang)}
            {source.contentWarning === 'NSFW' && ' · +18'}
          </span>
        </span>
      </Link>
      {source.supportsLatest && (
        <Link to={`/browse/source/${source.id}?modo=recientes`} className={buttonClass('ghost', 'sm', 'hover:bg-hover')}>
          Recientes
        </Link>
      )}
      <button
        type="button"
        aria-pressed={pinned}
        aria-label={pinned ? `Desfijar ${source.displayName}` : `Fijar ${source.displayName}`}
        title={pinned ? 'Desfijar fuente' : 'Fijar fuente'}
        onClick={onTogglePin}
        className={iconButtonClass('ghost', `size-10 hover:bg-hover ${pinned ? 'text-obi hover:text-obi' : 'text-faint'}`)}
      >
        <Icon name="star" filled={pinned} />
      </button>
    </li>
  );
}

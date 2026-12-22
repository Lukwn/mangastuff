import { useQueries, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { Disclosure, FilterChip } from '../../components/controls';
import { EmptyState, ErrorBanner, LoadingText, ShelfSkeleton, Spinner } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { PageHeader, SectionTitle } from '../../components/page-header';
import { Shelf } from '../../components/shelf';
import { SHELF_ITEM, TEXT_LINK, buttonClass } from '../../components/styles';
import type { SourceItemFragment } from '../../graphql/generated/graphql';
import { mangaQueryOptions } from '../manga/manga-queries';
import { MigrateDialog } from '../migration/migrate-dialog';
import { BestMatches } from './best-matches';
import { BrowseMangaCard } from './browse-manga-card';
import { type SourceManga, type SourcePage, sourceSearchPreviewQueryOptions, sourcesQueryOptions } from './browse-queries';
import { useBrowseSettings } from './browse-settings';
import { SearchForm } from './search-form';
import { bestMatches, sortByRelevance } from './search-matches';
import { SourceIcon } from './source-icon';
import { groupSourcesByLanguage, languageLabel, onePerSite, pickLanguage } from './source-utils';
import { useCan } from '../../lib/permissions';

function readAltTitles(state: unknown): string[] {
  if (typeof state !== 'object' || state === null || !('altTitles' in state)) return [];
  const raw: unknown = state.altTitles;
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === 'string' && item.trim() !== '');
}

/**
 * Searches every installed site (or only pinned sources) at once. Hits float to the top
 * while empty/errored sources fold cleanly into a collapsible section at the bottom.
 * With `?migrar=<mangaId>`, choosing a result moves that manga's progress to it.
 */
export function GlobalSearchPage() {
  const canInstall = useCan('INSTALL_EXTENSIONS');
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const query = searchParams.get('q')?.trim() ?? '';
  const altTitles = useMemo(() => readAltTitles(location.state), [location.state]);
  const migrateId = Number(searchParams.get('migrar')) || null;
  const migrating = useQuery({ ...mangaQueryOptions(migrateId ?? 0), enabled: migrateId !== null });
  const [migrateTo, setMigrateTo] = useState<SourceManga | null>(null);
  const searchPath = (value: string) =>
    `/browse/search?q=${encodeURIComponent(value)}${migrateId === null ? '' : `&migrar=${migrateId}`}`;
  const sources = useQuery(sourcesQueryOptions());
  const languages = useBrowseSettings((state) => state.languages);
  const pinnedSourceIds = useBrowseSettings((state) => state.pinnedSourceIds);
  const globalSearchScope = useBrowseSettings((state) => state.globalSearchScope);
  const setGlobalSearchScope = useBrowseSettings((state) => state.setGlobalSearchScope);

  const searchLanguage = useBrowseSettings((state) => state.searchLanguage);
  const setSearchLanguage = useBrowseSettings((state) => state.setSearchLanguage);

  const wantedLanguages = useMemo(
    () => [...(searchLanguage ? [searchLanguage] : []), ...navigator.languages, 'en', 'all'],
    [searchLanguage],
  );
  const { sources: allSites, languages: siteLanguages } = useMemo(
    () =>
      onePerSite(
        groupSourcesByLanguage(sources.data ?? [], languages).flatMap((group) => group.sources),
        wantedLanguages,
      ),
    [sources.data, languages, wantedLanguages],
  );
  const pinnedSources = useMemo(() => {
    const pinnedSet = new Set(pinnedSourceIds);
    return (sources.data ?? [])
      .filter((source) => pinnedSet.has(source.id))
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [sources.data, pinnedSourceIds]);

  const activeScope = pinnedSources.length > 0 ? globalSearchScope : 'all';
  const searched = activeScope === 'pinned' ? pinnedSources : allSites;

  return (
    <section className="space-y-6">
      <PageHeader
        title={migrateId === null ? 'Búsqueda global' : 'Cambiar de fuente'}
        back={
          migrateId === null
            ? { to: '/browse', label: 'Explorar' }
            : { to: `/manga/${migrateId}`, label: 'Volver a la ficha' }
        }
      >
        {migrateId !== null &&
          (migrating.isError
            ? `No se pudo cargar el manga: ${migrating.error.message}`
            : `Elige la versión a la que quieres pasar tu progreso${migrating.data ? ` de «${migrating.data.title}»` : ''}.`)}
      </PageHeader>

      <div className="space-y-4">
        <SearchForm
          key={query}
          initialQuery={query}
          placeholder="Buscar en todas las fuentes"
          autoFocus={!query}
          onSearch={(value) => {
            if (value) {
              void navigate(searchPath(value), {
                replace: true,
                state: altTitles.length > 0 ? { altTitles } : undefined,
              });
            }
          }}
        />

        {pinnedSources.length > 0 && (
          <div role="group" aria-label="Ámbito de búsqueda" className="flex flex-wrap gap-2">
            <FilterChip active={activeScope === 'pinned'} onClick={() => setGlobalSearchScope('pinned')}>
              Solo fijadas ({pinnedSources.length})
            </FilterChip>
            <FilterChip active={activeScope === 'all'} onClick={() => setGlobalSearchScope('all')}>
              Todas ({allSites.length})
            </FilterChip>
          </div>
        )}

        {activeScope === 'all' && siteLanguages.length > 1 && (
          <label className="flex w-fit items-center gap-3 text-sm font-medium text-muted">
            Idioma
            <select
              value={pickLanguage(siteLanguages, wantedLanguages)}
              onChange={(event) => setSearchLanguage(event.target.value)}
              className="field select w-auto max-w-60"
            >
              {siteLanguages.map((lang) => (
                <option key={lang} value={lang}>
                  {languageLabel(lang)}
                </option>
              ))}
            </select>
          </label>
        )}

        {altTitles.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[0.8125rem] text-muted">Otros títulos:</span>
            {altTitles.map((alt) => (
              <FilterChip
                key={alt}
                active={alt.toLowerCase() === query.toLowerCase()}
                onClick={() => void navigate(searchPath(alt), { replace: true, state: { altTitles } })}
              >
                {alt}
              </FilterChip>
            ))}
          </div>
        )}

        {activeScope === 'all' && languages && (
          <p className="text-[0.8125rem] text-muted">
            Solo en las fuentes de los idiomas elegidos en{' '}
            <Link to="/browse" className={TEXT_LINK}>
              Explorar
            </Link>
            .
          </p>
        )}
      </div>

      {!query ? null : sources.isPending ? (
        <LoadingText>Cargando fuentes…</LoadingText>
      ) : sources.isError ? (
        <ErrorBanner onRetry={() => void sources.refetch()}>
          No se pudieron cargar las fuentes: {sources.error.message}
        </ErrorBanner>
      ) : searched.length === 0 ? (
        <EmptyState
          icon="puzzle"
          title="No hay fuentes disponibles con los filtros actuales"
          detail={
            canInstall
              ? 'Instala una extensión o ajusta los idiomas en Explorar.'
              : 'Ajusta los idiomas en Explorar. Las extensiones las instala quien administra el servidor.'
          }
        >
          {canInstall && (
            <Link to="/extensions" className={buttonClass('primary')}>
              Instalar una extensión
            </Link>
          )}
          <Link to="/browse" className={buttonClass()}>
            Ajustar idiomas
          </Link>
        </EmptyState>
      ) : (
        <SearchResultsList
          sources={searched}
          query={query}
          migrateId={migrateId}
          onSelect={migrating.data ? setMigrateTo : undefined}
        />
      )}

      {migrating.data && migrateTo && (
        <MigrateDialog key={migrateTo.id} from={migrating.data} to={migrateTo} onClose={() => setMigrateTo(null)} />
      )}
    </section>
  );
}

interface RankedResult {
  source: SourceItemFragment;
  isPending: boolean;
  isError: boolean;
  data: SourcePage | undefined;
  refetch: () => void;
}

interface SearchResultsListProps {
  sources: readonly SourceItemFragment[];
  query: string;
  /** The manga being moved to another source: it is not a valid destination. */
  migrateId: number | null;
  onSelect: ((manga: SourceManga) => void) | undefined;
}

function SearchResultsList({ sources, query, migrateId, onSelect }: SearchResultsListProps) {
  const results = useQueries({
    queries: sources.map((source) => sourceSearchPreviewQueryOptions(source.id, query)),
  });

  const entries: RankedResult[] = sources.map((source, index) => {
    const result = results[index];
    return {
      source,
      isPending: result?.isPending ?? true,
      isError: result?.isError ?? false,
      data: result?.data && {
        ...result.data,
        mangas: sortByRelevance(
          result.data.mangas.filter((manga) => manga.id !== migrateId),
          query,
        ),
      },
      refetch: () => {
        void result?.refetch();
      },
    };
  });

  const withHits = entries.filter((entry) => (entry.data?.mangas.length ?? 0) > 0);
  const pending = entries.filter((entry) => entry.isPending);
  const emptyOrError = entries.filter((entry) => !entry.isPending && (entry.isError || (entry.data?.mangas.length ?? 0) === 0));

  // With a single source its own row, already sorted by similarity, says the same.
  const matches =
    sources.length > 1
      ? bestMatches(
          entries.flatMap(({ source, data }) => (data ? [{ source, mangas: data.mangas }] : [])),
          query,
        )
      : [];
  const showMatches = sources.length > 1 && (matches.length > 0 || pending.length > 0);

  return (
    <div className="space-y-12 pt-3 sm:pt-5">
      {showMatches && (
        <BestMatches
          key={query}
          matches={matches}
          pending={pending.length}
          total={sources.length}
          onSelect={onSelect}
        />
      )}

      <div className="space-y-8">
        {showMatches && (withHits.length > 0 || pending.length > 0) && <SectionTitle>Por fuente</SectionTitle>}

        {withHits.map((entry) => (
          <SourceResultRow
            key={entry.source.id}
            entry={entry}
            query={query}
            migrating={migrateId !== null}
            onSelect={onSelect}
          />
        ))}

        {pending.map((entry) => (
          <SourceResultRow key={entry.source.id} entry={entry} query={query} />
        ))}

        {emptyOrError.length > 0 && (
          <Disclosure title="Sin resultados o con error" count={emptyOrError.length}>
            <div className="space-y-4">
              {emptyOrError.map((entry) => (
                <SourceResultRow key={entry.source.id} entry={entry} query={query} compact />
              ))}
            </div>
          </Disclosure>
        )}
      </div>
    </div>
  );
}

function SourceResultRow({
  entry,
  query,
  compact = false,
  migrating = false,
  onSelect,
}: {
  entry: RankedResult;
  query: string;
  compact?: boolean;
  migrating?: boolean;
  onSelect?: ((manga: SourceManga) => void) | undefined;
}) {
  const { source, isPending, isError, data, refetch } = entry;
  const mangas = data?.mangas ?? [];

  return (
    <section data-testid="global-search-source" aria-label={source.displayName}>
      <div className={`flex items-center gap-3 ${compact ? '' : 'mb-3'}`}>
        <SourceIcon name={source.displayName} iconUrl={source.iconUrl} size={compact ? 'size-7' : 'size-9'} />
        <div className={`min-w-0 flex-1 ${compact ? 'flex items-baseline gap-2' : ''}`}>
          <h2 className={`truncate ${compact ? 'text-sm font-medium' : 'font-bold'}`}>{source.displayName}</h2>
          <p className="shrink-0 text-xs text-muted">{languageLabel(source.lang)}</p>
        </div>
        {isPending && <Spinner />}
        {mangas.length > 0 && !migrating && (
          <Link
            to={`/browse/source/${source.id}?q=${encodeURIComponent(query)}`}
            className={buttonClass('ghost', 'sm', '-mr-2')}
          >
            Ver todo
            <Icon name="right" className="size-4" />
          </Link>
        )}
        {compact &&
          (isError ? (
            <button type="button" onClick={refetch} className={buttonClass('danger', 'sm')}>
              Error · Reintentar
            </button>
          ) : (
            <span className="shrink-0 text-xs text-faint">Sin resultados</span>
          ))}
      </div>

      {!compact &&
        (isPending ? (
          <ShelfSkeleton />
        ) : (
          <Shelf>
            {mangas.map((manga) => (
              <li key={manga.id} className={SHELF_ITEM}>
                <BrowseMangaCard manga={manga} onSelect={onSelect} />
              </li>
            ))}
          </Shelf>
        ))}
    </section>
  );
}

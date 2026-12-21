import { useQueries, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import type { SourceItemFragment } from '../../graphql/generated/graphql';
import { BrowseMangaCard } from './browse-manga-card';
import { type SourcePage, sourceSearchPreviewQueryOptions, sourcesQueryOptions } from './browse-queries';
import { useBrowseSettings } from './browse-settings';
import { SearchForm } from './search-form';
import { SourceIcon } from './source-icon';
import { groupSourcesByLanguage, languageLabel } from './source-utils';

function readAltTitles(state: unknown): string[] {
  if (typeof state !== 'object' || state === null || !('altTitles' in state)) return [];
  const raw: unknown = state.altTitles;
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === 'string' && item.trim() !== '');
}

/**
 * Searches every installed source (or only pinned ones) at once. Hits float to the top
 * while empty/errored sources fold cleanly into a collapsible section at the bottom.
 */
export function GlobalSearchPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const query = searchParams.get('q')?.trim() ?? '';
  const altTitles = useMemo(() => readAltTitles(location.state), [location.state]);
  const sources = useQuery(sourcesQueryOptions());
  const languages = useBrowseSettings((state) => state.languages);
  const pinnedSourceIds = useBrowseSettings((state) => state.pinnedSourceIds);
  const globalSearchScope = useBrowseSettings((state) => state.globalSearchScope);
  const setGlobalSearchScope = useBrowseSettings((state) => state.setGlobalSearchScope);

  const allLanguageSources = useMemo(
    () => groupSourcesByLanguage(sources.data ?? [], languages).flatMap((group) => group.sources),
    [sources.data, languages],
  );
  const pinnedSources = useMemo(() => {
    const pinnedSet = new Set(pinnedSourceIds);
    return (sources.data ?? [])
      .filter((source) => pinnedSet.has(source.id))
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [sources.data, pinnedSourceIds]);

  const activeScope = pinnedSources.length > 0 ? globalSearchScope : 'all';
  const searched = activeScope === 'pinned' ? pinnedSources : allLanguageSources;

  return (
    <section className="space-y-5">
      <Link to="/browse" className="text-sm text-neutral-400 hover:text-white">
        ← Explorar
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">Búsqueda global</h1>
      <SearchForm
        key={query}
        initialQuery={query}
        placeholder="Buscar en todas las fuentes"
        autoFocus={!query}
        onSearch={(value) => {
          if (value) {
            void navigate(`/browse/search?q=${encodeURIComponent(value)}`, {
              replace: true,
              state: altTitles.length > 0 ? { altTitles } : undefined,
            });
          }
        }}
      />

      {pinnedSources.length > 0 && (
        <div role="group" aria-label="Ámbito de búsqueda" className="flex flex-wrap gap-1.5">
          <button
            type="button"
            aria-pressed={activeScope === 'pinned'}
            onClick={() => setGlobalSearchScope('pinned')}
            className={`rounded-full border px-3 py-1 text-xs transition-colors ${
              activeScope === 'pinned'
                ? 'border-neutral-200 bg-neutral-100 font-medium text-black'
                : 'border-neutral-800 text-neutral-300 hover:border-neutral-600 hover:text-white'
            }`}
          >
            Solo fijadas ({pinnedSources.length})
          </button>
          <button
            type="button"
            aria-pressed={activeScope === 'all'}
            onClick={() => setGlobalSearchScope('all')}
            className={`rounded-full border px-3 py-1 text-xs transition-colors ${
              activeScope === 'all'
                ? 'border-neutral-200 bg-neutral-100 font-medium text-black'
                : 'border-neutral-800 text-neutral-300 hover:border-neutral-600 hover:text-white'
            }`}
          >
            Todas ({allLanguageSources.length})
          </button>
        </div>
      )}

      {altTitles.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-neutral-500">Otros títulos:</span>
          {altTitles.map((alt) => {
            const active = alt.toLowerCase() === query.toLowerCase();
            return (
              <button
                key={alt}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  void navigate(`/browse/search?q=${encodeURIComponent(alt)}`, {
                    replace: true,
                    state: { altTitles },
                  })
                }
                className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                  active
                    ? 'border-neutral-200 bg-neutral-100 text-black'
                    : 'border-neutral-800 text-neutral-300 hover:border-neutral-600 hover:text-white'
                }`}
              >
                {alt}
              </button>
            );
          })}
        </div>
      )}

      {activeScope === 'all' && languages && (
        <p className="text-xs text-neutral-500">
          Solo en las fuentes de los idiomas elegidos en{' '}
          <Link to="/browse" className="underline hover:text-white">
            Explorar
          </Link>
          .
        </p>
      )}

      {!query ? null : sources.isPending ? (
        <p className="text-sm text-neutral-500">Cargando fuentes…</p>
      ) : sources.isError ? (
        <p className="text-sm text-neutral-400">No se pudieron cargar las fuentes: {sources.error.message}</p>
      ) : searched.length === 0 ? (
        <div className="space-y-2 py-8 text-center text-sm text-neutral-400">
          <p>No hay fuentes disponibles con los filtros actuales.</p>
          <p>
            <Link to="/extensions" className="underline hover:text-white">
              Instala una extensión
            </Link>{' '}
            o ajusta los idiomas en{' '}
            <Link to="/browse" className="underline hover:text-white">
              Explorar
            </Link>
            .
          </p>
        </div>
      ) : (
        <SearchResultsList sources={searched} query={query} />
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

function SearchResultsList({ sources, query }: { sources: readonly SourceItemFragment[]; query: string }) {
  const results = useQueries({
    queries: sources.map((source) => sourceSearchPreviewQueryOptions(source.id, query)),
  });

  const entries: RankedResult[] = sources.map((source, index) => {
    const result = results[index];
    return {
      source,
      isPending: result?.isPending ?? true,
      isError: result?.isError ?? false,
      data: result?.data,
      refetch: () => {
        void result?.refetch();
      },
    };
  });

  const withHits = entries.filter((entry) => (entry.data?.mangas.length ?? 0) > 0);
  const pending = entries.filter((entry) => entry.isPending);
  const emptyOrError = entries.filter((entry) => !entry.isPending && (entry.isError || (entry.data?.mangas.length ?? 0) === 0));

  return (
    <div className="space-y-6">
      {withHits.map((entry) => (
        <SourceResultRow key={entry.source.id} entry={entry} query={query} />
      ))}

      {pending.map((entry) => (
        <SourceResultRow key={entry.source.id} entry={entry} query={query} />
      ))}

      {emptyOrError.length > 0 && (
        <details className="group rounded-lg border border-neutral-900">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm text-neutral-400 select-none hover:text-neutral-200">
            <span aria-hidden="true" className="text-neutral-500 transition-transform group-open:rotate-90">
              ›
            </span>
            <span>Sin resultados o error ({emptyOrError.length})</span>
          </summary>
          <div className="space-y-4 border-t border-neutral-900 px-3 py-3">
            {emptyOrError.map((entry) => (
              <SourceResultRow key={entry.source.id} entry={entry} query={query} compact />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

function SourceResultRow({
  entry,
  query,
  compact = false,
}: {
  entry: RankedResult;
  query: string;
  compact?: boolean;
}) {
  const { source, isPending, isError, data, refetch } = entry;
  const mangas = data?.mangas ?? [];

  return (
    <section data-testid="global-search-source" aria-label={source.displayName}>
      <div className={`${compact ? 'flex items-center gap-2' : 'mb-2 flex items-center gap-2'}`}>
        <SourceIcon name={source.displayName} iconUrl={source.iconUrl} size="size-6" />
        <h2 className="min-w-0 truncate text-sm font-medium text-neutral-100">{source.displayName}</h2>
        <span className="shrink-0 text-xs text-neutral-500">{languageLabel(source.lang)}</span>
        {mangas.length > 0 && (
          <Link
            to={`/browse/source/${source.id}?q=${encodeURIComponent(query)}`}
            className="ml-auto shrink-0 text-sm text-neutral-400 hover:text-white"
          >
            Ver todo →
          </Link>
        )}
        {compact && isError && (
          <button type="button" onClick={refetch} className="ml-auto shrink-0 text-xs text-amber-400 underline">
            Error · Reintentar
          </button>
        )}
        {compact && !isError && (
          <span className="ml-auto shrink-0 text-xs text-neutral-600">Sin resultados</span>
        )}
      </div>

      {!compact &&
        (isPending ? (
          <div className="no-scrollbar flex gap-3 overflow-hidden" aria-busy="true">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="aspect-[2/3] w-28 shrink-0 animate-pulse rounded-lg bg-neutral-900" />
            ))}
          </div>
        ) : (
          <ul className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-2 sm:gap-3">
            {mangas.map((manga) => (
              <li key={manga.id} className="w-28 shrink-0">
                <BrowseMangaCard manga={manga} />
              </li>
            ))}
          </ul>
        ))}
    </section>
  );
}

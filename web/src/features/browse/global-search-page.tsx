import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import type { SourceItemFragment } from '../../graphql/generated/graphql';
import { BrowseMangaCard } from './browse-manga-card';
import { sourceSearchPreviewQueryOptions, sourcesQueryOptions } from './browse-queries';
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
 * Searches every installed source (of the chosen languages) at once. Each source is a
 * separate, rate-limited scrape; its row fills in as soon as it answers.
 */
export function GlobalSearchPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const query = searchParams.get('q')?.trim() ?? '';
  const altTitles = useMemo(() => readAltTitles(location.state), [location.state]);
  const sources = useQuery(sourcesQueryOptions());
  const languages = useBrowseSettings((state) => state.languages);

  const searched = useMemo(
    () => groupSourcesByLanguage(sources.data ?? [], languages).flatMap((group) => group.sources),
    [sources.data, languages],
  );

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
      {languages && (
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
        <div className="space-y-6">
          {searched.map((source) => (
            <SourceResults key={source.id} source={source} query={query} />
          ))}
        </div>
      )}
    </section>
  );
}

function SourceResults({ source, query }: { source: SourceItemFragment; query: string }) {
  const results = useQuery(sourceSearchPreviewQueryOptions(source.id, query));
  const mangas = results.data?.mangas ?? [];

  return (
    <section data-testid="global-search-source" aria-label={source.displayName}>
      <div className="mb-2 flex items-center gap-2">
        <SourceIcon name={source.displayName} iconUrl={source.iconUrl} size="size-6" />
        <h2 className="min-w-0 truncate text-sm font-medium text-neutral-100">{source.displayName}</h2>
        <span className="text-xs text-neutral-500">{languageLabel(source.lang)}</span>
        {mangas.length > 0 && (
          <Link
            to={`/browse/source/${source.id}?q=${encodeURIComponent(query)}`}
            className="ml-auto shrink-0 text-sm text-neutral-400 hover:text-white"
          >
            Ver todo →
          </Link>
        )}
      </div>
      {results.isPending ? (
        <div className="flex gap-3 overflow-hidden" aria-busy="true">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="aspect-[2/3] w-28 shrink-0 animate-pulse rounded-lg bg-neutral-900" />
          ))}
        </div>
      ) : results.isError ? (
        <p className="flex items-center gap-3 text-sm text-neutral-500">
          La fuente no respondió.
          <button type="button" onClick={() => void results.refetch()} className="text-neutral-300 underline">
            Reintentar
          </button>
        </p>
      ) : mangas.length === 0 ? (
        <p className="text-sm text-neutral-500">Sin resultados.</p>
      ) : (
        <ul className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:thin]">
          {mangas.map((manga) => (
            <li key={manga.id} className="w-28 shrink-0">
              <BrowseMangaCard manga={manga} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

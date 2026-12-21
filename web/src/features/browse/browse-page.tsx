import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useDeferredValue, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { SourceItemFragment } from '../../graphql/generated/graphql';
import { normalizeForSearch } from '../library/library-utils';
import { sourcesQueryOptions } from './browse-queries';
import { useBrowseSettings } from './browse-settings';
import { LanguageFilter } from './language-filter';
import { SearchForm } from './search-form';
import { SourceIcon } from './source-icon';
import { availableLanguages, groupSourcesByLanguage, languageLabel } from './source-utils';

/** Explorar: global search box, language filter, pinned sources and installed sources by language. */
export function BrowsePage() {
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

  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">Explorar</h1>

      <SearchForm
        initialQuery=""
        placeholder="Buscar en todas las fuentes"
        onSearch={(query) => {
          if (query) void navigate(`/browse/search?q=${encodeURIComponent(query)}`);
        }}
      />

      <div className="space-y-3">
        <input
          type="search"
          value={nameFilter}
          onChange={(event) => setNameFilter(event.target.value)}
          placeholder="Filtrar fuentes por nombre"
          aria-label="Filtrar fuentes por nombre"
          className="w-full rounded-md border border-neutral-800 bg-neutral-950 px-3 py-1.5 text-sm placeholder:text-neutral-600 focus:border-neutral-500 focus:outline-none sm:w-72"
        />
        <LanguageFilter languages={languages} />
      </div>

      {sources.isPending ? (
        <p className="text-sm text-neutral-500">Cargando fuentes…</p>
      ) : sources.isError ? (
        <div className="space-y-3 text-sm text-neutral-400">
          <p>No se pudieron cargar las fuentes: {sources.error.message}</p>
          <button
            type="button"
            onClick={() => void sources.refetch()}
            className="rounded-md bg-neutral-800 px-4 py-2 text-neutral-100 hover:bg-neutral-700"
          >
            Reintentar
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {pinnedSources.length > 0 && (
            <SourceGroup title={`Fijadas (${pinnedSources.length})`}>
              {pinnedSources.map((source) => (
                <SourceRow
                  key={source.id}
                  source={source}
                  pinned
                  onTogglePin={() => settings.togglePinnedSource(source.id)}
                />
              ))}
            </SourceGroup>
          )}
          {lastSource && !pinnedSet.has(lastSource.id) && (
            <SourceGroup title="Usada recientemente">
              <SourceRow
                source={lastSource}
                pinned={false}
                onTogglePin={() => settings.togglePinnedSource(lastSource.id)}
              />
            </SourceGroup>
          )}
          {groups.map((group) => (
            <SourceGroup key={group.lang} title={group.label}>
              {group.sources.map((source) => (
                <SourceRow
                  key={source.id}
                  source={source}
                  pinned={pinnedSet.has(source.id)}
                  onTogglePin={() => settings.togglePinnedSource(source.id)}
                />
              ))}
            </SourceGroup>
          ))}
          {groups.length === 0 && normalizedFilter !== '' && (
            <p className="py-8 text-center text-sm text-neutral-500">Ninguna fuente coincide con «{nameFilter}».</p>
          )}
          {sources.data.length <= 1 && (
            <p className="rounded-lg border border-neutral-800 p-4 text-sm text-neutral-400">
              Solo está la fuente local. Instala extensiones en{' '}
              <Link to="/extensions" className="text-neutral-100 underline">
                Extensiones
              </Link>{' '}
              para explorar más fuentes.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function SourceGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1">
      <h2 className="px-1 text-xs font-medium tracking-wide text-neutral-500 uppercase">{title}</h2>
      <ul className="divide-y divide-neutral-900 rounded-lg border border-neutral-900">{children}</ul>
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
    <li data-testid="source-row">
      <div className="flex items-center gap-2 px-3 py-2">
        <Link to={`/browse/source/${source.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-md py-1">
          <SourceIcon name={source.displayName} iconUrl={source.iconUrl} />
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-neutral-100">{source.displayName}</span>
            <span className="block text-xs text-neutral-500">
              {languageLabel(source.lang)}
              {source.contentWarning === 'NSFW' && ' · +18'}
            </span>
          </span>
        </Link>
        {source.supportsLatest && (
          <Link
            to={`/browse/source/${source.id}?modo=recientes`}
            className="shrink-0 rounded-md px-2.5 py-1.5 text-xs text-neutral-300 hover:bg-neutral-900 hover:text-white sm:px-3 sm:text-sm"
          >
            Recientes
          </Link>
        )}
        <button
          type="button"
          aria-pressed={pinned}
          aria-label={pinned ? `Desfijar ${source.displayName}` : `Fijar ${source.displayName}`}
          title={pinned ? 'Desfijar fuente' : 'Fijar fuente'}
          onClick={onTogglePin}
          className={`flex size-10 shrink-0 items-center justify-center rounded-md text-base transition-colors hover:bg-neutral-900 ${
            pinned ? 'text-amber-400' : 'text-neutral-600 hover:text-neutral-300'
          }`}
        >
          {pinned ? '★' : '☆'}
        </button>
      </div>
    </li>
  );
}

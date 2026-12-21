import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useMemo } from 'react';
import { Link, useNavigate } from 'react-router';
import type { SourceItemFragment } from '../../graphql/generated/graphql';
import { sourcesQueryOptions } from './browse-queries';
import { useBrowseSettings } from './browse-settings';
import { SearchForm } from './search-form';
import { SourceIcon } from './source-icon';
import { availableLanguages, groupSourcesByLanguage, languageLabel } from './source-utils';

/** Explorar: global search box, language filter and installed sources by language. */
export function BrowsePage() {
  const navigate = useNavigate();
  const sources = useQuery(sourcesQueryOptions());
  const settings = useBrowseSettings();

  const languages = useMemo(() => availableLanguages(sources.data ?? []), [sources.data]);
  const groups = useMemo(
    () => groupSourcesByLanguage(sources.data ?? [], settings.languages),
    [sources.data, settings.languages],
  );
  const lastSource = sources.data?.find((source) => source.id === settings.lastSourceId);

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Explorar</h1>

      <SearchForm
        initialQuery=""
        placeholder="Buscar en todas las fuentes"
        onSearch={(query) => {
          if (query) void navigate(`/browse/search?q=${encodeURIComponent(query)}`);
        }}
      />

      {languages.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Idiomas">
          <Chip active={settings.languages === null} onClick={settings.showAllLanguages}>
            Todos
          </Chip>
          {languages.map((lang) => (
            <Chip
              key={lang}
              active={settings.languages?.includes(lang) ?? false}
              onClick={() => settings.toggleLanguage(lang, languages)}
            >
              {languageLabel(lang)}
            </Chip>
          ))}
        </div>
      )}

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
          {lastSource && (
            <SourceGroup title="Usada recientemente">
              <SourceRow source={lastSource} />
            </SourceGroup>
          )}
          {groups.map((group) => (
            <SourceGroup key={group.lang} title={group.label}>
              {group.sources.map((source) => (
                <SourceRow key={source.id} source={source} />
              ))}
            </SourceGroup>
          ))}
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

function SourceRow({ source }: { source: SourceItemFragment }) {
  return (
    <li data-testid="source-row">
      <div className="flex items-center gap-3 px-3 py-2">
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
            className="shrink-0 rounded-md px-3 py-1.5 text-sm text-neutral-300 hover:bg-neutral-900 hover:text-white"
          >
            Recientes
          </Link>
        )}
      </div>
    </li>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-sm transition-colors ${
        active ? 'border-neutral-200 bg-neutral-100 text-black' : 'border-neutral-800 text-neutral-300 hover:text-white'
      }`}
    >
      {children}
    </button>
  );
}

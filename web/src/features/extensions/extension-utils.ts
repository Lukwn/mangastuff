import type { ExtensionItemFragment } from '../../graphql/generated/graphql';
import { languageLabel } from '../browse/source-utils';
import { normalizeForSearch } from '../library/library-utils';

export interface ExtensionSection {
  id: string;
  title: string;
  extensions: ExtensionItemFragment[];
}

export interface ExtensionFilters {
  query: string;
  /** null = every language. */
  languages: readonly string[] | null;
  showNsfw: boolean;
}

/**
 * Sections like Mihon: pending updates, installed, then available ones by language
 * ("all" first). The language and +18 filters only narrow the available ones; the
 * name search applies to every section. Empty sections are dropped.
 */
export function buildExtensionSections(
  extensions: readonly ExtensionItemFragment[],
  { query, languages, showNsfw }: ExtensionFilters,
): ExtensionSection[] {
  const needle = normalizeForSearch(query);
  const matches = needle
    ? extensions.filter((extension) => normalizeForSearch(extension.name).includes(needle))
    : [...extensions];

  const updates = matches.filter((extension) => extension.isInstalled && extension.hasUpdate);
  const installed = matches.filter((extension) => extension.isInstalled && !extension.hasUpdate);
  const available = new Map<string, ExtensionItemFragment[]>();
  for (const extension of matches) {
    if (extension.isInstalled) continue;
    if (!showNsfw && extension.contentWarning === 'NSFW') continue;
    if (languages && !languages.includes(extension.lang)) continue;
    available.set(extension.lang, [...(available.get(extension.lang) ?? []), extension]);
  }

  const availableSections = [...available.entries()]
    .map(([lang, list]) => ({ id: `lang-${lang}`, title: languageLabel(lang), lang, extensions: list }))
    .sort((a, b) => Number(b.lang === 'all') - Number(a.lang === 'all') || a.title.localeCompare(b.title))
    .map(({ id, title, extensions: list }) => ({ id, title, extensions: list }));

  return [
    { id: 'updates', title: 'Actualizaciones pendientes', extensions: updates },
    { id: 'installed', title: 'Instaladas', extensions: installed },
    ...availableSections,
  ].filter((section) => section.extensions.length > 0);
}

/** Languages that have at least one extension, sorted by their Spanish name. */
export function extensionLanguages(extensions: readonly ExtensionItemFragment[]): string[] {
  return [...new Set(extensions.map((extension) => extension.lang))].sort((a, b) =>
    languageLabel(a).localeCompare(languageLabel(b)),
  );
}

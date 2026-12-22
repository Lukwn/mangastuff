import type { SourceItemFragment } from '../../graphql/generated/graphql';

/** Suwayomi's language code for the local source. */
export const LOCAL_SOURCE_LANG = 'localsourcelang';

const SPECIAL_LANGUAGES: Record<string, string> = {
  [LOCAL_SOURCE_LANG]: 'Local',
  all: 'Varios idiomas',
  other: 'Otros',
};

// `fallback: 'none'` returns undefined for codes without a name (instead of echoing them).
const languageNames = new Intl.DisplayNames(['es'], { type: 'language', fallback: 'none' });
const englishLanguageNames = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });

/** "es" → "español", "pt-BR" → "portugués (Brasil)", "all" → "Varios idiomas". */
export function languageLabel(lang: string): string {
  const special = SPECIAL_LANGUAGES[lang];
  if (special) return special;
  try {
    const name = languageNames.of(lang) ?? englishLanguageNames.of(lang);
    return name ? name.charAt(0).toUpperCase() + name.slice(1) : lang.toUpperCase();
  } catch {
    return lang.toUpperCase(); // Not a valid BCP 47 tag.
  }
}

export interface LanguageGroup {
  lang: string;
  label: string;
  sources: SourceItemFragment[];
}

/**
 * Sources grouped by language: local first, then multi-language, then by label.
 * `languages` (null = all) keeps only the chosen ones; the local source always shows.
 */
export function groupSourcesByLanguage(
  sources: readonly SourceItemFragment[],
  languages: readonly string[] | null,
): LanguageGroup[] {
  const groups = new Map<string, SourceItemFragment[]>();
  for (const source of sources) {
    if (languages && source.lang !== LOCAL_SOURCE_LANG && !languages.includes(source.lang)) continue;
    groups.set(source.lang, [...(groups.get(source.lang) ?? []), source]);
  }
  const rank = (lang: string) => (lang === LOCAL_SOURCE_LANG ? 0 : lang === 'all' ? 1 : 2);
  return [...groups.entries()]
    .map(([lang, list]) => ({
      lang,
      label: languageLabel(lang),
      sources: list.sort((a, b) => a.displayName.localeCompare(b.displayName)),
    }))
    .sort((a, b) => rank(a.lang) - rank(b.lang) || a.label.localeCompare(b.label));
}

/** Distinct languages of the installed sources (local excluded), for the filter chips. */
export function availableLanguages(sources: readonly SourceItemFragment[]): string[] {
  return [...new Set(sources.map((source) => source.lang))]
    .filter((lang) => lang !== LOCAL_SOURCE_LANG)
    .sort((a, b) => languageLabel(a).localeCompare(languageLabel(b)));
}

/** The first language of `wanted` that is on offer; a regional one also accepts its base. */
export function pickLanguage(offered: readonly string[], wanted: readonly string[]): string | undefined {
  const base = (lang: string) => lang.toLowerCase().split('-')[0];
  for (const lang of wanted) {
    const match =
      offered.find((item) => item.toLowerCase() === lang.toLowerCase()) ??
      offered.find((item) => item.toLowerCase() === base(lang)) ??
      offered.find((item) => base(item) === base(lang));
    if (match) return match;
  }
  return offered[0];
}

/**
 * An extension may install the same site once per language (MangaDex: 62), and all of them
 * find the same manga: keeps one of each, in the first language of `wanted` that it has.
 * `languages` are those there was a choice of.
 */
export function onePerSite(
  sources: readonly SourceItemFragment[],
  wanted: readonly string[],
): { sources: SourceItemFragment[]; languages: string[] } {
  // The icon belongs to the extension: two of them may have sources with the same name.
  const sites = new Map<string, SourceItemFragment[]>();
  for (const source of sources) {
    const key = `${source.iconUrl} ${source.name}`;
    sites.set(key, [...(sites.get(key) ?? []), source]);
  }
  const languages = new Set<string>();
  const chosen = [...sites.values()].map((site) => {
    const offered = site.map((source) => source.lang);
    if (site.length > 1) for (const lang of offered) languages.add(lang);
    const lang = pickLanguage(offered, wanted);
    return site.find((source) => source.lang === lang)!;
  });
  return {
    sources: chosen,
    languages: [...languages].sort((a, b) => languageLabel(a).localeCompare(languageLabel(b))),
  };
}

/** Catalog result lists may repeat a manga across pages: keep the first occurrence. */
export function dedupeById<T extends { id: number }>(items: readonly T[]): T[] {
  const seen = new Set<number>();
  return items.filter((item) => (seen.has(item.id) ? false : (seen.add(item.id), true)));
}

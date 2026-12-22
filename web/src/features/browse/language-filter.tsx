import { Disclosure, FilterChip } from '../../components/controls';
import { useBrowseSettings } from './browse-settings';
import { languageLabel } from './source-utils';

/** Above this many languages the chips fold into a disclosure. */
const INLINE_LIMIT = 6;

/**
 * Language chips bound to the shared language preference (Explorar and Extensiones
 * use the same one). Renders nothing with a single language.
 */
export function LanguageFilter({ languages }: { languages: readonly string[] }) {
  const selected = useBrowseSettings((state) => state.languages);
  const toggleLanguage = useBrowseSettings((state) => state.toggleLanguage);
  const showAllLanguages = useBrowseSettings((state) => state.showAllLanguages);
  if (languages.length <= 1) return null;

  const chips = (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Idiomas">
      <FilterChip active={selected === null} onClick={showAllLanguages}>
        Todos
      </FilterChip>
      {languages.map((lang) => (
        <FilterChip key={lang} active={selected?.includes(lang) ?? false} onClick={() => toggleLanguage(lang, languages)}>
          {languageLabel(lang)}
        </FilterChip>
      ))}
    </div>
  );
  if (languages.length <= INLINE_LIMIT) return chips;

  const summary = selected === null ? 'Todos' : selected.map(languageLabel).join(', ');
  return (
    <Disclosure
      title={
        <>
          Idiomas: <span className="font-medium text-muted">{summary}</span>
        </>
      }
    >
      {chips}
    </Disclosure>
  );
}

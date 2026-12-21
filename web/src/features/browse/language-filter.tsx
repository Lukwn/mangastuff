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
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Idiomas">
      <Chip active={selected === null} onClick={showAllLanguages}>
        Todos
      </Chip>
      {languages.map((lang) => (
        <Chip key={lang} active={selected?.includes(lang) ?? false} onClick={() => toggleLanguage(lang, languages)}>
          {languageLabel(lang)}
        </Chip>
      ))}
    </div>
  );
  if (languages.length <= INLINE_LIMIT) return chips;

  const summary = selected === null ? 'Todos' : selected.map(languageLabel).join(', ');
  return (
    <details className="group rounded-lg border border-neutral-900">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm text-neutral-300 select-none hover:text-white">
        <span aria-hidden="true" className="text-neutral-500 transition-transform group-open:rotate-90">
          ›
        </span>
        <span className="shrink-0">Idiomas:</span>
        <span className="truncate text-neutral-100">{summary}</span>
      </summary>
      <div className="px-3 pb-3">{chips}</div>
    </details>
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

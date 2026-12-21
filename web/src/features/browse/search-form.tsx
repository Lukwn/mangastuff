import { useState } from 'react';

interface SearchFormProps {
  initialQuery: string;
  placeholder: string;
  onSearch: (query: string) => void;
  autoFocus?: boolean;
}

/** Search box that only acts on submit: every search scrapes remote sources. */
export function SearchForm({ initialQuery, placeholder, onSearch, autoFocus = false }: SearchFormProps) {
  const [value, setValue] = useState(initialQuery);
  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(value.trim());
      }}
      className="flex gap-2"
    >
      <input
        type="search"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- search pages exist to type in
        autoFocus={autoFocus}
        className="min-w-0 flex-1 rounded-md border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm placeholder:text-neutral-600 focus:border-neutral-500 focus:outline-none"
      />
      <button
        type="submit"
        className="shrink-0 rounded-md bg-neutral-100 px-4 py-2 text-sm font-medium text-black hover:bg-white"
      >
        Buscar
      </button>
    </form>
  );
}

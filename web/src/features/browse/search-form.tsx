import { useState } from 'react';
import { FilterInput } from '../../components/controls';
import { buttonClass } from '../../components/styles';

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
      <FilterInput
        className="flex-1"
        placeholder={placeholder}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- search pages exist to type in
        autoFocus={autoFocus}
      />
      <button type="submit" className={buttonClass()}>
        Buscar
      </button>
    </form>
  );
}

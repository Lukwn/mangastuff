import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { MangaCover } from '../../components/manga-cover';
import { coverOf } from '../../lib/own-cover';
import { libraryMangasQueryOptions } from '../library/library-queries';
import { searchLibrary, splitMatch } from './search-utils';

/**
 * The whole screen is the search box: what is typed is as large as a headline, and the
 * covers of the library follow it. The sources, which are slow, only when asked for.
 */
export function SearchOverlay({ initial, onClose }: { initial: string; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const [text, setText] = useState(initial);
  const mangas = useQuery(libraryMangasQueryOptions());
  const query = text.trim();
  const results = useMemo(() => searchLibrary(mangas.data ?? [], query), [mangas.data, query]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    const input = inputRef.current;
    input?.focus();
    input?.setSelectionRange(input.value.length, input.value.length);
  }, []);

  const searchSources = (event: FormEvent) => {
    event.preventDefault();
    if (!query) return;
    onClose();
    void navigate(`/browse/search?q=${encodeURIComponent(query)}`);
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-label="Buscar"
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto overscroll-contain bg-black text-fg transition-opacity duration-200 starting:opacity-0"
    >
      <div className="ps-(--edge-start) pe-(--edge-end) pt-[calc(1.5rem+env(safe-area-inset-top))] pb-16">
        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="h-10 font-semibold text-soft hover:text-obi">
            Cerrar
          </button>
        </div>
        <form role="search" onSubmit={searchSources} className="@container pt-[4dvh] sm:pt-[6dvh]">
          <input
            ref={inputRef}
            value={text}
            onChange={(event) => setText(event.target.value)}
            aria-label="Título del manga"
            placeholder="Busca"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            // Shrinks as the text grows, so that it is always seen whole.
            style={{ fontSize: `clamp(3.5rem, min(16rem, 100cqw / ${Math.max(query.length, 5) * 0.42}), 16rem)` }}
            className="title w-full bg-transparent leading-none caret-obi outline-none placeholder:text-white/18"
          />
          {query && (
            <button type="submit" className="mt-6 max-w-full truncate border-b-3 border-obi pb-0.5 font-semibold hover:text-obi">
              Buscar «{query}» en tus fuentes
            </button>
          )}
        </form>

        {results.length > 0 && (
          <ul
            aria-label={query ? 'En tu biblioteca' : 'Lo último que has leído'}
            className="mt-10 grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4 sm:gap-x-5 lg:grid-cols-6"
          >
            {results.map((manga) => {
              const [before, match, after] = splitMatch(manga.title, query);
              return (
                <li key={manga.id}>
                  <Link to={`/manga/${manga.id}`} onClick={onClose} className="group block">
                    <MangaCover title={manga.title} thumbnailUrl={coverOf(manga)} eager />
                    <p className="mt-3 line-clamp-2 text-sm leading-snug font-bold sm:text-base">
                      {before}
                      {match && <mark className="bg-obi text-ground">{match}</mark>}
                      {after}
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {query && mangas.data && results.length === 0 && (
          <p className="mt-10 text-muted">No está en tu biblioteca. Pulsa Intro para buscarlo en tus fuentes.</p>
        )}
      </div>
    </dialog>
  );
}

import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Dialog } from '../../components/dialog';
import { CoverSkeleton, ShelfSkeleton, Spinner } from '../../components/feedback';
import { MangaCover } from '../../components/manga-cover';
import { SectionTitle } from '../../components/page-header';
import { Shelf } from '../../components/shelf';
import { BrowseMangaCard } from './browse-manga-card';
import type { SourceManga } from './browse-queries';
import { MAX_MATCHES, type MangaMatch, type MatchEntry } from './search-matches';
import { languageLabel } from './source-utils';

/** Larger than the covers of each source. */
const ITEM_CLASS = 'w-[8.75rem] shrink-0 snap-start sm:w-44 xl:w-52';

const ROW_CLASS = 'flex w-full items-center gap-3 px-2 py-2.5 text-left transition-colors hover:bg-raised';

/** Waits this long for the slower sources, so that most cards appear at once. */
const GRACE_MS = 2500;

interface BestMatchesProps {
  matches: readonly MangaMatch[];
  /** Sources that have not answered yet. */
  pending: number;
  /** Sources searched. */
  total: number;
  /** Instead of opening the manga. */
  onSelect?: ((manga: SourceManga) => void) | undefined;
}

/** One card per title that resembles the query, whichever sources have it. */
export function BestMatches({ matches, pending, total, onSelect }: BestMatchesProps) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), GRACE_MS);
    return () => clearTimeout(timer);
  }, []);
  if (matches.length === 0 && pending === 0) return null;
  const open = matches.find((match) => match.key === openKey);
  const loading = pending > 0 && (!waited || matches.length === 0);

  return (
    <section aria-label="Mejores coincidencias" data-testid="best-matches" className="space-y-3">
      <SectionTitle
        subtitle={
          <span role="status">
            {pending > 0 ? `Buscando… ${total - pending} de ${total} fuentes` : `${total} fuentes consultadas`}
          </span>
        }
      >
        Mejores coincidencias
      </SectionTitle>
      {loading ? (
        // The titles and notes of the cards take two or three lines more: what is below must not jump.
        <div className="pb-14">
          <ShelfSkeleton itemClass={ITEM_CLASS} />
        </div>
      ) : (
        <Shelf>
          {matches.map((match) => {
            const { manga, source } = match.entries[0]!;
            const single = match.entries.length === 1;
            return (
              <li key={match.key} className={ITEM_CLASS}>
                <BrowseMangaCard
                  // A cover that failed to load must not stick to the next manga shown here.
                  key={manga.id}
                  manga={manga}
                  eager
                  note={match.sourceCount > 1 ? `En ${match.sourceCount} fuentes` : source.name}
                  onSelect={single ? onSelect : () => setOpenKey(match.key)}
                />
              </li>
            );
          })}
          {pending > 0 &&
            matches.length < MAX_MATCHES &&
            Array.from({ length: 3 }, (_, index) => (
              <li key={`pending-${index}`} aria-hidden="true" className={ITEM_CLASS}>
                <CoverSkeleton />
              </li>
            ))}
        </Shelf>
      )}

      {open && (
        <Dialog
          title={open.title}
          description={onSelect ? 'Elige a cuál pasar tu progreso.' : 'Elige en qué fuente abrirlo.'}
          onClose={() => setOpenKey(null)}
        >
          <ul className="-mx-2 divide-y divide-line">
            {open.entries.map((entry) => (
              <li key={entry.manga.id}>
                {onSelect ? (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenKey(null);
                      onSelect(entry.manga);
                    }}
                    className={ROW_CLASS}
                  >
                    <EntryContent entry={entry} />
                  </button>
                ) : (
                  <Link to={`/manga/${entry.manga.id}`} onClick={() => setOpenKey(null)} className={ROW_CLASS}>
                    <EntryContent entry={entry} />
                  </Link>
                )}
              </li>
            ))}
          </ul>
          {pending > 0 && (
            <p role="status" className="mt-4 flex items-center gap-2.5 text-sm text-muted">
              <Spinner />
              {pending === 1 ? 'Buscando en una fuente más…' : `Buscando en ${pending} fuentes más…`}
            </p>
          )}
        </Dialog>
      )}
    </section>
  );
}

/** Each source shows its own cover: two different works may share a title. */
function EntryContent({ entry: { manga, source } }: { entry: MatchEntry }) {
  return (
    <>
      <MangaCover title={manga.title} thumbnailUrl={manga.thumbnailUrl} className="w-14 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">{source.name}</span>
        <span className="block text-xs text-muted">{languageLabel(source.lang)}</span>
        {manga.inLibrary && <span className="block text-xs text-ok">En tu biblioteca</span>}
      </span>
    </>
  );
}

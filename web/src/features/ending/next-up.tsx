import { useState } from 'react';
import { Link } from 'react-router';
import { buttonClass } from '../../components/styles';
import { coverOf } from '../../lib/own-cover';
import type { DiscoverMedia } from '../home/anilist-client';
import { DiscoverPreviewDialog } from '../home/discover-preview-dialog';
import { preferredTitle } from '../home/home-utils';
import type { LibraryManga } from '../library/library-utils';
import { useOpenTome } from '../reader/open-tome';
import type { Suggestion } from './use-ending-data';

const ACTION = buttonClass('ink', 'lg', 'hover:bg-fg! focus-visible:outline-ground');

const titleOf = ({ media, manga }: Suggestion) => manga?.title ?? preferredTitle(media);
const coverFor = ({ media, manga }: Suggestion) =>
  (manga ? coverOf(manga) : null) ?? media.coverImage.extraLarge ?? media.coverImage.large ?? undefined;

/** «Y ahora»: one suggestion printed large and a few more beside it. */
export function NextUp({ big, rest }: { big: Suggestion; rest: readonly Suggestion[] }) {
  const [preview, setPreview] = useState<DiscoverMedia | null>(null);

  return (
    <section
      aria-labelledby="ending-next"
      className="bleed mt-23 grid gap-7.5 bg-obi pt-11 pb-12 text-ground sm:py-14 xl:grid-cols-[minmax(0,1fr)_auto]"
    >
      <h2 id="ending-next" className="title col-span-full text-[clamp(4.5rem,14vw,11.875rem)] leading-[0.8]">
        Y ahora
      </h2>
      <div className="grid grid-cols-[min(42%,14.375rem)_minmax(0,1fr)] items-end gap-5">
        <div data-tome={big.manga ? '' : undefined} className="aspect-[2/3]">
          <img src={coverFor(big)} alt="" loading="lazy" className="h-full w-full object-cover" />
        </div>
        <div>
          <h3 className="title text-[clamp(2.75rem,7vw,5.25rem)] wrap-anywhere">{titleOf(big)}</h3>
          <p className="mt-3 mb-4.5 max-w-[22em] font-semibold">
            {big.manga
              ? 'Lo recomiendan los lectores de este, y ya lo tienes en tu biblioteca sin empezar.'
              : 'Lo recomiendan los lectores de este.'}
          </p>
          {big.manga ? (
            <StartReading manga={big.manga} />
          ) : (
            <button type="button" onClick={() => setPreview(big.media)} className={ACTION}>
              Ver más
            </button>
          )}
        </div>
      </div>
      {rest.length > 0 && (
        <ul className="grid grid-cols-[repeat(4,minmax(0,6.5rem))] items-start gap-3 self-end sm:flex sm:gap-4">
          {rest.map((pick) => {
            const card = (
              <>
                <img src={coverFor(pick)} alt="" loading="lazy" className="aspect-[2/3] w-full object-cover" />
                <span className="mt-2 line-clamp-3 block text-sm leading-snug font-bold decoration-2 underline-offset-4 group-hover:underline">
                  {titleOf(pick)}
                </span>
              </>
            );
            const className = 'group block w-full text-left focus-visible:outline-ground';
            return (
              <li key={pick.media.id} className="sm:w-[clamp(6.5rem,11vw,10.5rem)]">
                {pick.manga ? (
                  <Link to={`/manga/${pick.manga.id}`} className={className}>
                    {card}
                  </Link>
                ) : (
                  <button type="button" onClick={() => setPreview(pick.media)} className={className}>
                    {card}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {preview && (
        <DiscoverPreviewDialog
          key={preview.id}
          media={preview}
          libraryMatch={undefined}
          onSelectMedia={setPreview}
          onClose={() => setPreview(null)}
        />
      )}
    </section>
  );
}

function StartReading({ manga }: { manga: LibraryManga }) {
  const openTome = useOpenTome(manga);
  const first = manga.firstUnreadChapter;
  return (
    <Link
      to={first ? `/manga/${manga.id}/chapter/${first.id}` : `/manga/${manga.id}`}
      onClick={first ? (event) => openTome(event, { id: first.id, lastPageRead: 0 }) : undefined}
      className={ACTION}
    >
      Empezar a leer
    </Link>
  );
}

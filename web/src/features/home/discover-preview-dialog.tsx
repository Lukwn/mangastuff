import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { LibraryManga } from '../library/library-utils';
import type { DiscoverMedia } from './anilist-client';
import { mediaRecommendationsQueryOptions } from './home-queries';
import {
  cleanDescription,
  genreLabel,
  mediaStatusLabel,
  originLabel,
  preferredTitle,
  searchTitles,
} from './home-utils';
import { hideVariables, useHiddenMedia, useSetHidden } from './recommendation-queries';

interface DiscoverPreviewDialogProps {
  media: DiscoverMedia;
  libraryMatch: LibraryManga | undefined;
  onSelectMedia?: (media: DiscoverMedia) => void;
  onClose: () => void;
}

/**
 * Quick preview of an AniList entry on a native <dialog>, with direct links to read
 * it from the library or search it across installed extensions (including alt titles).
 */
export function DiscoverPreviewDialog({
  media,
  libraryMatch,
  onSelectMedia,
  onClose,
}: DiscoverPreviewDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [expanded, setExpanded] = useState(false);
  const hidden = useHiddenMedia();
  const setHidden = useSetHidden();
  const isHidden = hidden.data?.has(media.id) ?? false;
  const recommendations = useQuery(mediaRecommendationsQueryOptions(media.id, true));

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
  }, []);

  const similar = (recommendations.data ?? []).filter((item) => !hidden.data?.has(item.id));
  const title = preferredTitle(media);
  const secondaryTitle =
    media.title.romaji && media.title.romaji.toLowerCase() !== title.toLowerCase()
      ? media.title.romaji
      : null;
  const altTitles = searchTitles(media);
  const primarySearch = altTitles[0] ?? title;
  const description = cleanDescription(media.description);
  const longDescription = description.length > 260 || description.split('\n').length > 5;
  const metadata = [
    originLabel(media.countryOfOrigin),
    mediaStatusLabel(media.status),
    media.startDate?.year ? String(media.startDate.year) : null,
    media.chapters ? `${media.chapters} caps.` : null,
    media.averageScore !== null ? `★ ${media.averageScore}%` : null,
  ].filter((item): item is string => Boolean(item));

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
      aria-labelledby="discover-preview-title"
      className="m-0 mt-auto w-full max-w-none overflow-hidden rounded-t-2xl rounded-b-none border border-x-0 border-b-0 border-neutral-800 bg-neutral-950 p-0 pb-[env(safe-area-inset-bottom)] text-neutral-100 backdrop:bg-black/75 sm:m-auto sm:w-[min(34rem,calc(100vw-2rem))] sm:rounded-xl sm:border sm:pb-0"
    >
      <div className="relative max-h-[85dvh] overflow-y-auto">
        {media.bannerImage && (
          <div aria-hidden="true" className="relative h-28 overflow-hidden sm:h-32">
            <img src={media.bannerImage} alt="" className="h-full w-full object-cover opacity-60" />
            <div className="absolute inset-0 bg-gradient-to-t from-neutral-950 via-neutral-950/50 to-transparent" />
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="absolute top-3 right-3 z-10 flex size-10 items-center justify-center rounded-full bg-black/70 text-sm text-neutral-300 backdrop-blur hover:bg-neutral-800 hover:text-white"
        >
          ✕
        </button>

        <div className={`space-y-4 p-5 ${media.bannerImage ? '-mt-14 relative' : ''}`}>
          <div className="flex gap-4">
            <div className="w-24 shrink-0 sm:w-28">
              <div className="aspect-[2/3] overflow-hidden rounded-lg bg-neutral-900 shadow-xl">
                {media.coverImage.large ? (
                  <img
                    src={media.coverImage.large}
                    alt={`Portada de ${title}`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-3xl font-semibold text-neutral-700">
                    {title.slice(0, 1).toUpperCase()}
                  </div>
                )}
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-1.5 pt-2">
              <h2 id="discover-preview-title" className="text-lg font-semibold leading-snug sm:text-xl">
                {title}
              </h2>
              {secondaryTitle && (
                <p className="truncate text-xs text-neutral-400" title={secondaryTitle}>
                  {secondaryTitle}
                </p>
              )}
              {metadata.length > 0 && (
                <p className="text-xs text-neutral-300">{metadata.join(' · ')}</p>
              )}
              {libraryMatch && (
                <p className="inline-block rounded-full border border-emerald-900/70 bg-emerald-950/60 px-2 py-0.5 text-xs text-emerald-300">
                  ✓ En tu biblioteca
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {libraryMatch ? (
              <>
                {libraryMatch.firstUnreadChapter && (
                  <Link
                    to={`/manga/${libraryMatch.id}/chapter/${libraryMatch.firstUnreadChapter.id}`}
                    onClick={onClose}
                    className="rounded-md bg-neutral-100 px-4 py-2 text-sm font-medium text-black hover:bg-white"
                  >
                    Continuar leyendo
                  </Link>
                )}
                <Link
                  to={`/manga/${libraryMatch.id}`}
                  onClick={onClose}
                  className={`rounded-md px-4 py-2 text-sm font-medium ${
                    libraryMatch.firstUnreadChapter
                      ? 'border border-neutral-700 text-neutral-200 hover:bg-neutral-900'
                      : 'bg-neutral-100 text-black hover:bg-white'
                  }`}
                >
                  Abrir ficha
                </Link>
                <Link
                  to={`/browse/search?q=${encodeURIComponent(primarySearch)}`}
                  state={{ altTitles }}
                  onClick={onClose}
                  className="rounded-md border border-neutral-800 px-3 py-2 text-sm text-neutral-300 hover:bg-neutral-900 hover:text-white"
                >
                  Buscar en otras extensiones
                </Link>
              </>
            ) : (
              <Link
                to={`/browse/search?q=${encodeURIComponent(primarySearch)}`}
                state={{ altTitles }}
                onClick={onClose}
                className="rounded-md bg-neutral-100 px-4 py-2 text-sm font-medium text-black hover:bg-white"
              >
                Buscar en mis extensiones
              </Link>
            )}
            {!libraryMatch && (
              <button
                type="button"
                aria-pressed={isHidden}
                disabled={hidden.isPending}
                onClick={() => setHidden.mutate(hideVariables(media, !isHidden))}
                className="rounded-md border border-neutral-800 px-3 py-2 text-sm text-neutral-300 hover:bg-neutral-900 hover:text-white disabled:opacity-50"
              >
                {isHidden ? 'Oculto · Deshacer' : 'No me interesa'}
              </button>
            )}
          </div>

          {setHidden.isError && (
            <p role="alert" className="text-sm text-red-400">
              No se pudo guardar: {setHidden.error.message}
            </p>
          )}

          {altTitles.length > 1 && (
            <div className="space-y-1.5">
              <p className="text-xs text-neutral-500">Buscar con otro título:</p>
              <div className="flex flex-wrap gap-1.5">
                {altTitles.map((alt) => (
                  <Link
                    key={alt}
                    to={`/browse/search?q=${encodeURIComponent(alt)}`}
                    state={{ altTitles }}
                    onClick={onClose}
                    className="rounded-full border border-neutral-800 bg-neutral-900/60 px-2.5 py-1 text-xs text-neutral-300 hover:border-neutral-600 hover:text-white"
                  >
                    {alt}
                  </Link>
                ))}
              </div>
            </div>
          )}

          {media.genres.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Géneros">
              {media.genres.map((genre) => (
                <li
                  key={genre}
                  className="rounded-full border border-neutral-800 px-2.5 py-0.5 text-xs text-neutral-300"
                >
                  {genreLabel(genre)}
                </li>
              ))}
            </ul>
          )}

          {description && (
            <div>
              <p
                className={`text-sm leading-relaxed whitespace-pre-line text-neutral-300 ${
                  expanded || !longDescription ? '' : 'line-clamp-5'
                }`}
              >
                {description}
              </p>
              {longDescription && (
                <button
                  type="button"
                  onClick={() => setExpanded((value) => !value)}
                  className="mt-1 text-sm text-neutral-400 hover:text-white"
                >
                  {expanded ? 'Mostrar menos' : 'Mostrar más'}
                </button>
              )}
            </div>
          )}

          {onSelectMedia && similar.length > 0 && (
            <div className="space-y-2 border-t border-neutral-900 pt-3">
              <p className="text-xs font-medium tracking-wide text-neutral-500 uppercase">Similares</p>
              <ul className="no-scrollbar -mx-5 flex gap-2.5 overflow-x-auto px-5 pb-1">
                {similar.map((rec) => {
                  const recTitle = preferredTitle(rec);
                  return (
                    <li key={rec.id} className="w-20 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSelectMedia(rec)}
                        className="group block w-full rounded-md text-left focus-visible:outline-2 focus-visible:outline-neutral-200"
                      >
                        <div className="relative aspect-[2/3] overflow-hidden rounded-md bg-neutral-900">
                          {rec.coverImage.large ? (
                            <img
                              src={rec.coverImage.large}
                              alt={`Portada de ${recTitle}`}
                              loading="lazy"
                              className="h-full w-full object-cover transition-transform group-hover:scale-[1.03]"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center text-lg font-semibold text-neutral-700">
                              {recTitle.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          {rec.averageScore !== null && (
                            <span className="absolute top-1 left-1 rounded bg-black/75 px-1 py-0.5 text-[10px] font-medium text-neutral-100 tabular-nums">
                              ★{rec.averageScore}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11px] leading-tight text-neutral-300">{recTitle}</p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-neutral-900 pt-3">
            {media.siteUrl ? (
              <a
                href={media.siteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-neutral-400 underline hover:text-white"
              >
                Ver en AniList ↗
              </a>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-md px-3 py-1.5 text-sm text-neutral-300 hover:bg-neutral-900 hover:text-white"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}

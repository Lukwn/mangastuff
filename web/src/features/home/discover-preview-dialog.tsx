import { useQuery } from '@tanstack/react-query';
import { type CSSProperties, useState } from 'react';
import { Link } from 'react-router';
import { Dialog } from '../../components/dialog';
import { ErrorText } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { MangaCover } from '../../components/manga-cover';
import { TEXT_LINK, buttonClass, chipClass } from '../../components/styles';
import type { LibraryManga } from '../library/library-utils';
import type { DiscoverMedia } from './anilist-client';
import { DiscoverCard } from './discover-shelf';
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

/** The screentone closes on the colour of the dialog, not of the page. */
const SHEET_TONE = { '--tone': 'var(--color-surface)' } as CSSProperties;

interface DiscoverPreviewDialogProps {
  media: DiscoverMedia;
  libraryMatch: LibraryManga | undefined;
  onSelectMedia?: (media: DiscoverMedia) => void;
  onClose: () => void;
}

/**
 * Quick preview of an AniList entry with direct links to read
 * it from the library or search it across installed extensions (including alt titles).
 */
export function DiscoverPreviewDialog({
  media,
  libraryMatch,
  onSelectMedia,
  onClose,
}: DiscoverPreviewDialogProps) {
  const [expanded, setExpanded] = useState(false);
  const hidden = useHiddenMedia();
  const setHidden = useSetHidden();
  const isHidden = hidden.data?.has(media.id) ?? false;
  const recommendations = useQuery(mediaRecommendationsQueryOptions(media.id, true));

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
  ].filter((item): item is string => Boolean(item));

  return (
    <Dialog
      title={title}
      width="42rem"
      onClose={onClose}
      hero={(titleId) => (
        <div className="relative isolate flex min-h-52 items-end px-5 pt-20 pb-5 sm:min-h-64" style={SHEET_TONE}>
          <div aria-hidden="true" className="absolute inset-0 -z-10 overflow-hidden">
            <img
              src={media.bannerImage ?? media.coverImage.large ?? ''}
              alt=""
              className={`h-full w-full object-cover ${media.bannerImage ? '' : 'scale-125 opacity-60 blur-2xl'}`}
            />
            <div className="absolute inset-0 bg-linear-to-t from-surface via-surface/70 to-surface/10" />
            <div className="halftone absolute inset-x-0 bottom-0 h-[8.25rem]" />
          </div>
          <div className="flex w-full items-end gap-4 sm:gap-5">
            <MangaCover
              title={title}
              thumbnailUrl={media.coverImage.extraLarge ?? media.coverImage.large}
              alt={`Portada de ${title}`}
              eager
              className="w-26 shrink-0 sm:w-32"
            />
            <div className="min-w-0 flex-1 space-y-1.5">
              <h2 id={titleId} className="line-clamp-3 text-2xl leading-tight font-extrabold tracking-tight sm:text-3xl">
                {title}
              </h2>
              {secondaryTitle && (
                <p className="truncate text-sm text-soft" title={secondaryTitle}>
                  {secondaryTitle}
                </p>
              )}
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] font-medium text-soft">
                {media.averageScore !== null && (
                  <span className="flex items-center gap-1 font-bold text-obi">
                    <Icon name="star" filled className="size-3.5" />
                    {media.averageScore}%
                  </span>
                )}
                {metadata.join(' · ')}
              </p>
              {libraryMatch && (
                <p className="flex items-center gap-1.5 text-[0.8125rem] font-semibold text-ok">
                  <Icon name="check" className="size-4" />
                  En tu biblioteca
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap gap-2">
          {libraryMatch ? (
            <>
              {libraryMatch.firstUnreadChapter && (
                <Link
                  to={`/manga/${libraryMatch.id}/chapter/${libraryMatch.firstUnreadChapter.id}`}
                  onClick={onClose}
                  className={buttonClass('primary')}
                >
                  <Icon name="play" filled className="size-4" />
                  Continuar leyendo
                </Link>
              )}
              <Link
                to={`/manga/${libraryMatch.id}`}
                onClick={onClose}
                className={buttonClass(libraryMatch.firstUnreadChapter ? 'secondary' : 'primary')}
              >
                Abrir ficha
              </Link>
              <Link
                to={`/browse/search?q=${encodeURIComponent(primarySearch)}`}
                state={{ altTitles }}
                onClick={onClose}
                className={buttonClass()}
              >
                Buscar en otras extensiones
              </Link>
            </>
          ) : (
            <>
              <Link
                to={`/browse/search?q=${encodeURIComponent(primarySearch)}`}
                state={{ altTitles }}
                onClick={onClose}
                className={buttonClass('primary')}
              >
                <Icon name="search" className="size-4.5" />
                Buscar en mis extensiones
              </Link>
              <button
                type="button"
                aria-pressed={isHidden}
                disabled={hidden.isPending}
                onClick={() => setHidden.mutate(hideVariables(media, !isHidden))}
                className={buttonClass()}
              >
                <Icon name="eyeOff" className="size-4.5" />
                {isHidden ? 'Oculto · Deshacer' : 'No me interesa'}
              </button>
            </>
          )}
        </div>

        {setHidden.isError && <ErrorText>No se pudo guardar: {setHidden.error.message}</ErrorText>}

        {description && (
          <div>
            <p
              className={`max-w-[68ch] text-[0.9375rem] leading-relaxed text-soft ${
                expanded || !longDescription ? 'whitespace-pre-line' : 'line-clamp-5'
              }`}
            >
              {description}
            </p>
            {longDescription && (
              <button type="button" onClick={() => setExpanded((value) => !value)} className={`mt-1.5 text-sm ${TEXT_LINK}`}>
                {expanded ? 'Mostrar menos' : 'Mostrar más'}
              </button>
            )}
          </div>
        )}

        {media.genres.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label="Géneros">
            {media.genres.map((genre) => (
              <li key={genre} className="rounded-full bg-raised px-3 py-1 text-xs font-medium text-muted">
                {genreLabel(genre)}
              </li>
            ))}
          </ul>
        )}

        {altTitles.length > 1 && (
          <div className="space-y-2">
            <h3 className="text-sm font-bold">Buscar con otro título</h3>
            <div className="flex flex-wrap gap-2">
              {altTitles.map((alt) => (
                <Link
                  key={alt}
                  to={`/browse/search?q=${encodeURIComponent(alt)}`}
                  state={{ altTitles }}
                  onClick={onClose}
                  className={`${chipClass(false)} max-w-full`}
                >
                  <span className="truncate">{alt}</span>
                </Link>
              ))}
            </div>
          </div>
        )}

        {onSelectMedia && similar.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-bold">Similares</h3>
            <ul className="no-scrollbar -mx-5 flex gap-3 overflow-x-auto px-5 pt-1 pb-1">
              {similar.map((rec) => (
                <li key={rec.id} className="w-24 shrink-0 sm:w-28">
                  <DiscoverCard media={rec} showOriginBadge={false} inLibrary={false} onSelect={onSelectMedia} />
                </li>
              ))}
            </ul>
          </div>
        )}

        {media.siteUrl && (
          <a
            href={media.siteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex items-center gap-1.5 text-sm ${TEXT_LINK}`}
          >
            Ver en AniList
            <Icon name="external" className="size-4" />
          </a>
        )}
      </div>
    </Dialog>
  );
}

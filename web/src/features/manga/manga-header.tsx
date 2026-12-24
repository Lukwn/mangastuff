import { Fragment, type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import { ErrorText, Spinner } from '../../components/feedback';
import { InkTitle } from '../../components/ink-title';
import { OneInk } from '../../components/one-ink';
import { TEXT_LINK, buttonClass } from '../../components/styles';
import type { MangaDetailFragment, MangaStatus } from '../../graphql/generated/graphql';
import { crossOriginOf } from '../../lib/cross-origin';
import { ownCover } from '../../lib/own-cover';
import { useSharpestCover } from '../../lib/sharpest-cover';
import { COVER_TRANSITION } from '../../lib/view-transition';
import { CastDialog } from '../cast/cast-dialog';
import { useMangaArtState } from '../home/manga-art';
import { useOpenTome } from '../reader/open-tome';
import { TrackingDialog } from '../tracking/tracking-dialog';
import { BatchDialog } from './batch-dialog';
import { CategoryDialog } from './category-dialog';
import { batchSize, hasEnded, isGathering } from './chapter-batch';
import type { ReadTarget } from './chapter-utils';
import { useSetInLibrary, useUpdateMangaCategories } from './manga-queries';
import { MENU_ITEM, MoreMenu } from './more-menu';
import { useStory } from './use-story';

const STATUS_LABELS: Record<MangaStatus, string | null> = {
  ONGOING: 'En publicación',
  COMPLETED: 'Completado',
  PUBLISHING_FINISHED: 'Publicación finalizada',
  ON_HIATUS: 'En pausa',
  CANCELLED: 'Cancelado',
  LICENSED: 'Licenciado',
  UNKNOWN: null,
};

interface MangaHeaderProps {
  manga: MangaDetailFragment;
  readTarget: ReadTarget | null;
  /** «327, leídos hasta el 58». */
  progress: string | null;
  refreshing: boolean;
  onRefresh: () => void;
  /** The series is over and read: it has a closing page. */
  finished: boolean;
}

export function MangaHeader({ manga, readTarget, progress, refreshing, onRefresh, finished }: MangaHeaderProps) {
  const { art, settled } = useMangaArtState(manga);
  const cover = useSharpestCover(manga, art?.coverImage.extraLarge);
  // Whoever chose a cover wants to see it: no banner over it.
  const own = ownCover(manga.meta);
  const banner = own ? null : art?.bannerImage;
  const openTome = useOpenTome(manga);
  const [bannerLoaded, setBannerLoaded] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [trackingOpen, setTrackingOpen] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [castOpen, setCastOpen] = useState(false);
  const story = useStory(manga);
  const setInLibrary = useSetInLibrary(manga.id);
  const updateCategories = useUpdateMangaCategories(manga.id);

  const authors = [...new Set([manga.author, manga.artist].filter((name): name is string => Boolean(name)))];
  const categoryNames = manga.categories.nodes.map((category) => category.name);
  const description = manga.description?.trim();
  // Only offer "show more" when the text can exceed the clamped lines.
  const longDescription = description !== undefined && (description.length > 320 || description.split('\n').length > 5);
  const searchUrl = `/browse/search?q=${encodeURIComponent(manga.title)}`;

  const batch = batchSize(manga.meta);
  const canBatch = batch > 0 || !hasEnded(manga.status);
  const batchFact = isGathering(manga) ? `${manga.unreadCount} de ${batch}` : `De ${batch} en ${batch}`;

  const facts: [label: string, value: ReactNode][] = [
    [
      'Autor',
      authors.length > 0 &&
        authors.map((name, index) => (
          <Fragment key={name}>
            {index > 0 && ', '}
            <Link to={`/manga/${manga.id}/autor`} state={{ author: name }} className={TEXT_LINK}>
              {name}
            </Link>
          </Fragment>
        )),
    ],
    ...story.facts,
    ['Estado', STATUS_LABELS[manga.status]],
    ['Capítulos', progress],
    ['Fuente', manga.source?.displayName],
    ['Género', manga.genre.join(', ')],
    ['Categorías', manga.inLibrary && categoryNames.join(', ')],
    ['Juntar', manga.inLibrary && batch > 0 && batchFact],
    ['Seguimiento', manga.trackRecords.nodes.length > 0 && 'Activado'],
  ];

  return (
    <header className="relative -mt-(--page-top)">
      {/* The cover is there from the start; the banner, wider, goes over it if there is one. */}
      <div className="-ms-(--edge-start) -me-(--edge-end) relative h-[min(24rem,50svh)] overflow-hidden md:h-[clamp(20rem,50svh,34rem)]">
        {!banner && (settled || own !== null) && (
          <OneInk
            cover={cover.src}
            position="50% 30%"
            className="absolute inset-y-0 left-0 w-[56vw] max-md:hidden"
          />
        )}
        <div
          data-tome=""
          className="absolute inset-y-0 right-0 w-full md:w-[44vw]"
          style={{ viewTransitionName: COVER_TRANSITION }}
        >
          {cover.src && (
            <img
              crossOrigin={crossOriginOf(cover.src)}
              src={cover.src}
              onError={cover.onError}
              alt={`Portada de ${manga.title}`}
              className="h-full w-full object-cover object-[50%_22%]"
            />
          )}
        </div>
        {banner && (
          <img
            src={banner}
            alt=""
            onLoad={() => setBannerLoaded(true)}
            className={`absolute inset-0 h-full w-full object-cover object-[50%_25%] transition-opacity duration-500 ${bannerLoaded ? '' : 'opacity-0'}`}
          />
        )}
      </div>

      <InkTitle className="relative -mt-16 w-full [--title-h:17rem] [--title-max:9rem] md:-mt-[min(13.5vw,12.5rem,20svh)] md:w-[92%] md:[--title-h:min(27rem,46svh)] md:[--title-max:min(24vw,23rem,36svh)]">
        {manga.title}
      </InkTitle>

      <div className="mt-3 grid gap-x-24 gap-y-10 md:mt-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            {readTarget && (
              <Link
                to={`/manga/${manga.id}/chapter/${readTarget.chapter.id}`}
                onClick={(event) => openTome(event, readTarget.chapter)}
                className={buttonClass('primary', 'lg', 'max-md:min-w-0 max-md:flex-1')}
              >
                <span className="truncate">{readTarget.label}</span>
              </Link>
            )}
            {!manga.inLibrary && (
              <button
                type="button"
                disabled={setInLibrary.isPending}
                onClick={() => setInLibrary.mutate(true)}
                className={buttonClass(readTarget ? 'secondary' : 'primary', 'lg')}
              >
                Añadir a la biblioteca
              </button>
            )}
            <MoreMenu>
              {(close) => {
                const run = (action: () => void) => () => {
                  close();
                  action();
                };
                return (
                  <>
                    {manga.inLibrary && (
                      <li>
                        <button type="button" onClick={run(() => setCategoriesOpen(true))} className={MENU_ITEM}>
                          Categorías
                        </button>
                      </li>
                    )}
                    {manga.inLibrary && canBatch && (
                      <li>
                        <button type="button" onClick={run(() => setBatchOpen(true))} className={MENU_ITEM}>
                          Juntar capítulos
                        </button>
                      </li>
                    )}
                    {manga.inLibrary && (
                      <li>
                        <Link to={`/manga/${manga.id}/portada`} className={MENU_ITEM}>
                          Cambiar la portada
                        </Link>
                      </li>
                    )}
                    <li>
                      <button type="button" onClick={run(() => setTrackingOpen(true))} className={MENU_ITEM}>
                        Seguimiento
                      </button>
                    </li>
                    <li>
                      <button type="button" onClick={run(() => setCastOpen(true))} className={MENU_ITEM}>
                        Reparto
                      </button>
                    </li>
                    {finished && (
                      <li>
                        <Link to={`/manga/${manga.id}/fin`} className={MENU_ITEM}>
                          Ver la página final
                        </Link>
                      </li>
                    )}
                    <li>
                      <button type="button" disabled={refreshing} onClick={run(onRefresh)} className={MENU_ITEM}>
                        Buscar capítulos nuevos
                      </button>
                    </li>
                    {manga.inLibrary && (
                      <li>
                        <Link to={`${searchUrl}&migrar=${manga.id}`} className={MENU_ITEM}>
                          Cambiar de fuente
                        </Link>
                      </li>
                    )}
                    <li>
                      <Link to={searchUrl} className={MENU_ITEM}>
                        Buscar en otras fuentes
                      </Link>
                    </li>
                    {manga.realUrl && (
                      <li>
                        <a href={manga.realUrl} target="_blank" rel="noopener noreferrer" onClick={close} className={MENU_ITEM}>
                          Ver en la web
                        </a>
                      </li>
                    )}
                    {manga.inLibrary && (
                      <li>
                        <button
                          type="button"
                          disabled={setInLibrary.isPending}
                          onClick={run(() => setInLibrary.mutate(false))}
                          className={MENU_ITEM}
                        >
                          Quitar de la biblioteca
                        </button>
                      </li>
                    )}
                  </>
                );
              }}
            </MoreMenu>
            {refreshing && (
              <p role="status" className="flex items-center gap-2.5 text-sm font-semibold text-muted">
                <Spinner />
                Buscando capítulos…
              </p>
            )}
          </div>

          {setInLibrary.isError && (
            <ErrorText>No se pudo actualizar la biblioteca: {setInLibrary.error.message}</ErrorText>
          )}
          {updateCategories.isError && (
            <ErrorText>No se pudieron guardar las categorías: {updateCategories.error.message}</ErrorText>
          )}

          {description && (
            <div className="mt-8 max-w-[44rem] md:mt-10">
              <p
                className={`leading-relaxed text-soft md:text-xl ${
                  expanded || !longDescription ? 'whitespace-pre-line' : 'line-clamp-4'
                }`}
              >
                {description}
              </p>
              {longDescription && (
                <button type="button" onClick={() => setExpanded((value) => !value)} className={`mt-2 ${TEXT_LINK}`}>
                  {expanded ? 'Leer menos' : 'Leer más'}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Like the last page of a volume. */}
        <dl className="grid grid-cols-[6.75rem_minmax(0,1fr)] self-start border-b border-line">
          {facts.map(
            ([label, value]) =>
              value && (
                <div key={label} className="col-span-full grid grid-cols-subgrid border-t border-line py-2.75">
                  <dt className="text-muted">{label}</dt>
                  <dd className="font-semibold">{value}</dd>
                </div>
              ),
          )}
        </dl>
      </div>

      {story.preview}
      {castOpen && <CastDialog manga={manga} onClose={() => setCastOpen(false)} />}
      {batchOpen && <BatchDialog mangaId={manga.id} current={batch} onClose={() => setBatchOpen(false)} />}
      {trackingOpen && <TrackingDialog manga={manga} onClose={() => setTrackingOpen(false)} />}
      {categoriesOpen && (
        <CategoryDialog
          current={manga.categories.nodes.map((category) => category.id)}
          saving={updateCategories.isPending}
          onSave={(change) => updateCategories.mutate(change, { onSuccess: () => setCategoriesOpen(false) })}
          onClose={() => setCategoriesOpen(false)}
        />
      )}
    </header>
  );
}

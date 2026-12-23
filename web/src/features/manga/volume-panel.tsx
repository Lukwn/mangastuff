import { type ReactNode, useRef, useState } from 'react';
import { Link } from 'react-router';
import { buttonClass } from '../../components/styles';
import type { ChapterListItemFragment, MangaDetailFragment } from '../../graphql/generated/graphql';
import type { DownloadQueueItem } from '../downloads/download-queries';
import { useOpenTome } from '../reader/open-tome';
import { chapterReference } from './chapter-label';
import { type VolumeGroup, groupCaption, groupTitle } from './volume-groups';
import { SHELF_WIDTH, VolumeShelf } from './volume-shelf';

type Group = VolumeGroup<ChapterListItemFragment>;

const COLUMNS = 'mt-6 grid gap-y-8 lg:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] lg:gap-x-12';
/** On small screens the one in the strip is enough. */
const LARGE_COVER = 'mb-5 hidden aspect-[2/3] lg:flex';
const SECONDARY = buttonClass('secondary', 'lg', 'lg:h-10 lg:text-sm');

interface VolumeViewProps {
  manga: Pick<MangaDetailFragment, 'id' | 'meta' | 'genre' | 'thumbnailUrl'>;
  groups: readonly Group[];
  covers: ReadonlyMap<string, string>;
  nextChapterId: number | undefined;
  canDownload: boolean;
  queuedByChapter: ReadonlyMap<number, DownloadQueueItem>;
  downloading: boolean;
  onMarkRead: (ids: number[]) => void;
  onDownload: (ids: number[]) => void;
  list: (chapters: readonly ChapterListItemFragment[]) => ReactNode;
}

/** The strip of volumes and, under it, the open one. */
export function VolumeView({ groups, covers, nextChapterId, list, ...panel }: VolumeViewProps) {
  const startsAt = () =>
    (groups.find((group) => group.chapters.some((chapter) => chapter.id === nextChapterId)) ?? groups[0]!).key;
  const [picked, setPicked] = useState(startsAt);
  const open = groups.find((group) => group.key === picked) ?? groups.find((group) => group.key === startsAt())!;

  return (
    <>
      <VolumeShelf groups={groups} covers={covers} open={open.key} onOpen={setPicked} />
      <div className={COLUMNS}>
        <VolumePanel key={open.key} group={open} cover={covers.get(open.key)} {...panel} />
        <div className="min-w-0">{list(open.chapters)}</div>
      </div>
    </>
  );
}

/** The first chapter not read by any group, or the start once all are. */
function readAction({ volume, chapters, total, read }: Group) {
  if (read === total) return { chapter: chapters[0]!, label: volume === null ? 'Releer' : 'Releer el tomo' };
  const done = new Set(chapters.filter((chapter) => chapter.isRead).map((chapter) => chapter.chapterNumber));
  const chapter = chapters.find((item) => !item.isRead && !(item.chapterNumber >= 0 && done.has(item.chapterNumber)))!;
  const started = read > 0 || chapter.lastPageRead > 0;
  if (started) return { chapter, label: `Seguir por ${chapterReference(chapter)}` };
  return { chapter, label: volume === null ? 'Empezar a leer' : 'Empezar el tomo' };
}

function VolumePanel({
  manga,
  group,
  cover,
  canDownload,
  queuedByChapter,
  downloading,
  onMarkRead,
  onDownload,
}: Omit<VolumeViewProps, 'groups' | 'covers' | 'nextChapterId' | 'list'> & {
  group: Group;
  cover: string | undefined;
}) {
  const artRef = useRef<HTMLDivElement>(null);
  const openTome = useOpenTome(manga);
  const { chapter, label } = readAction(group);
  const unread = group.chapters.filter((item) => !item.isRead).map((item) => item.id);
  const missing = group.chapters
    .filter((item) => !item.isDownloaded && !queuedByChapter.has(item.id))
    .map((item) => item.id);
  const large = cover && `${cover}?size=512`;
  const openCover = () =>
    artRef.current?.offsetWidth ? artRef.current : document.querySelector<HTMLElement>('[data-open-volume]');

  return (
    <div className="lg:sticky lg:top-[calc(var(--stick-top)+1.5rem)] lg:self-start">
      <div ref={artRef} className={`${LARGE_COVER} items-center justify-center overflow-hidden bg-raised`}>
        {large ? (
          <img src={large} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
        ) : (
          <span className="title text-[4rem]">{group.volume ?? '···'}</span>
        )}
      </div>
      <h3 className={`title ${group.volume === null ? 'text-[3.5rem] lg:text-[3rem]' : 'text-[5rem] lg:text-[4rem]'}`}>
        {groupTitle(group)}
      </h3>
      <p className="mt-2 text-soft">{groupCaption(group)}</p>
      <div className="mt-5 flex flex-wrap gap-2 lg:flex-col lg:items-stretch">
        <Link
          to={`/manga/${manga.id}/chapter/${chapter.id}`}
          onClick={(event) => openTome(event, chapter, large ? { cover: large, art: openCover() } : undefined)}
          className={buttonClass('primary', 'lg')}
        >
          <span className="truncate">{label}</span>
        </Link>
        {group.read < group.total && (
          <button type="button" onClick={() => onMarkRead(unread)} className={SECONDARY}>
            Marcar como leído
          </button>
        )}
        {canDownload && missing.length > 0 && (
          <button
            type="button"
            disabled={downloading}
            onClick={() => onDownload(missing)}
            aria-label={`Descargar: ${groupTitle(group)}`}
            className={SECONDARY}
          >
            Descargar
          </button>
        )}
      </div>
    </div>
  );
}

/** Holds the place of the strip and the open volume while they are on their way. */
export function VolumeSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Buscando sus tomos…</span>
      <div className="bleed flex gap-2 overflow-hidden py-1">
        {Array.from({ length: 12 }, (_, index) => (
          <div key={index} className={SHELF_WIDTH}>
            <div className="skeleton aspect-[2/3]" />
            <div className="skeleton mt-2 h-6 w-8" />
          </div>
        ))}
      </div>
      <div className={COLUMNS}>
        <div>
          <div className={`skeleton ${LARGE_COVER} lg:block`} />
          <div className="skeleton h-20 w-52 max-w-full" />
          <div className="skeleton mt-5 h-14 w-44" />
        </div>
        <div className="space-y-2">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="skeleton h-20" />
          ))}
        </div>
      </div>
    </div>
  );
}

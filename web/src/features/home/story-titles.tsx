import { Fragment } from 'react';
import { Link } from 'react-router';
import { TEXT_LINK } from '../../components/styles';
import type { DiscoverMedia } from './anilist-client';
import type { StoryEntry } from './story';

/** The titles of one row. Without `linkLibrary`, the ones in the library open their preview too. */
export function StoryTitles({
  entries,
  linkLibrary = false,
  onPreview,
}: {
  entries: readonly StoryEntry[];
  linkLibrary?: boolean;
  onPreview: (media: DiscoverMedia) => void;
}) {
  return entries.map(({ media, manga, title }, index) => (
    <Fragment key={media.id}>
      {index > 0 && ', '}
      {linkLibrary && manga ? (
        <Link to={`/manga/${manga.id}`} className={TEXT_LINK}>
          {title}
        </Link>
      ) : (
        <button type="button" onClick={() => onPreview(media)} className={`${TEXT_LINK} text-left`}>
          {title}
        </button>
      )}
    </Fragment>
  ));
}

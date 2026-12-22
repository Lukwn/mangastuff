import { Link } from 'react-router';
import { Icon } from '../../components/icon';
import { buttonClass } from '../../components/styles';
import type { ChapterListItemFragment } from '../../graphql/generated/graphql';

interface ChapterEndPanelProps {
  mangaId: number;
  chapterName: string;
  next: ChapterListItemFragment | undefined;
}

/**
 * Shown after the last page: below it in cascade (tall on purpose, so the last page can
 * reach the "current page" line), as an extra page in paged modes.
 */
export function ChapterEndPanel({ mangaId, chapterName, next }: ChapterEndPanelProps) {
  return (
    <section className="flex min-h-[70dvh] flex-col items-center justify-center gap-5 px-6 text-center text-fg">
      <p className="text-sm text-faint">Fin de {chapterName}</p>
      {next ? (
        <Link
          to={`/manga/${mangaId}/chapter/${next.id}`}
          replace
          className={buttonClass('primary', 'lg', 'h-14 px-7 text-base')}
        >
          <span className="truncate">Siguiente: {next.name}</span>
          <Icon name="right" />
        </Link>
      ) : (
        <p className="text-2xl font-extrabold tracking-tight">No hay más capítulos</p>
      )}
      <Link to={`/manga/${mangaId}`} className={buttonClass('ghost')}>
        Volver a la ficha
      </Link>
    </section>
  );
}

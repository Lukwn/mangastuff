import { Link } from 'react-router';
import type { ChapterListItemFragment } from '../../graphql/generated/graphql';

interface ChapterEndPanelProps {
  mangaId: number;
  chapterName: string;
  next: ChapterListItemFragment | undefined;
}

/**
 * Shown after the last page. Tall on purpose: the last page must be able to reach the
 * "current page" line of the viewport so it gets tracked (and the chapter marked read).
 */
export function ChapterEndPanel({ mangaId, chapterName, next }: ChapterEndPanelProps) {
  return (
    <section className="flex min-h-[70dvh] flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="text-sm text-neutral-500">Fin de {chapterName}</p>
      {next ? (
        <Link
          to={`/manga/${mangaId}/chapter/${next.id}`}
          replace
          className="rounded-lg bg-neutral-100 px-6 py-3 font-medium text-black hover:bg-white"
        >
          Siguiente: {next.name}
        </Link>
      ) : (
        <p className="text-neutral-300">No hay más capítulos</p>
      )}
      <Link to={`/manga/${mangaId}`} className="text-sm text-neutral-500 underline hover:text-neutral-200">
        Volver a la ficha
      </Link>
    </section>
  );
}

import { Link, useParams } from 'react-router';

// Full-screen reader shell (pure black). Reading modes come next.
export function ReaderPage() {
  const { mangaId, chapterId } = useParams();

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-black text-sm text-neutral-500">
      <p>
        Lector · manga {mangaId} · capítulo {chapterId}
      </p>
      <Link to={`/manga/${mangaId ?? ''}`} className="underline hover:text-white">
        Volver a la ficha
      </Link>
    </div>
  );
}

import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <div className="flex flex-col items-center gap-4 py-16 text-center">
      <p className="text-lg font-medium">Página no encontrada</p>
      <Link to="/" className="text-sm text-neutral-400 underline hover:text-white">
        Volver a la biblioteca
      </Link>
    </div>
  );
}

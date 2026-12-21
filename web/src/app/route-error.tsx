import { isRouteErrorResponse, Link, useRouteError } from 'react-router';

export function RouteError() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error
      ? error.message
      : 'Error desconocido';

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-lg font-medium">Algo ha fallado</p>
      <p className="max-w-md text-sm text-neutral-400">{message}</p>
      <Link to="/" className="rounded-md bg-neutral-800 px-4 py-2 text-sm hover:bg-neutral-700">
        Volver a la biblioteca
      </Link>
    </div>
  );
}

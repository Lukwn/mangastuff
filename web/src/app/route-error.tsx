import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { EmptyState } from '../components/feedback';
import { buttonClass } from '../components/styles';

export function RouteError() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error
      ? error.message
      : 'Error desconocido';

  return (
    <div className="flex min-h-dvh flex-col justify-center">
      <EmptyState icon="alert" title="Algo ha fallado" detail={message}>
        <Link to="/" className={buttonClass('primary')}>
          Volver al inicio
        </Link>
      </EmptyState>
    </div>
  );
}

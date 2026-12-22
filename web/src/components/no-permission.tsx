import { Link } from 'react-router';
import { EmptyState } from './feedback';
import { buttonClass } from './styles';

/** Takes the place of a page this account cannot use. */
export function NoPermission({ detail }: { detail: string }) {
  return (
    <EmptyState icon="alert" title="Sin permiso" detail={detail}>
      <Link to="/" className={buttonClass()}>
        Ir al inicio
      </Link>
    </EmptyState>
  );
}

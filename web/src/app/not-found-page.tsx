import { Link } from 'react-router';
import { EmptyState } from '../components/feedback';
import { buttonClass } from '../components/styles';

export function NotFoundPage() {
  return (
    <EmptyState icon="book" title="Página no encontrada" detail="Esta dirección no lleva a ninguna parte del lector.">
      <Link to="/" className={buttonClass('primary')}>
        Volver al inicio
      </Link>
    </EmptyState>
  );
}

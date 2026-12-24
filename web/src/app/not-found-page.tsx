import { Link } from 'react-router';
import { ArtPage } from '../components/art-page';
import { buttonClass } from '../components/styles';

export function NotFoundPage() {
  return (
    <ArtPage title="Aquí no hay nada" detail="Esta dirección no lleva a ninguna parte.">
      <Link to="/" className={buttonClass('primary')}>
        Volver al inicio
      </Link>
    </ArtPage>
  );
}

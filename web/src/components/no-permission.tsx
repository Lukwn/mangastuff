import { Link } from 'react-router';
import { ArtPage } from './art-page';
import { buttonClass } from './styles';

/** Takes the place of a page this account cannot use. */
export function NoPermission({ detail }: { detail: string }) {
  return (
    <ArtPage title="Sin permiso" detail={detail}>
      <Link to="/" className={buttonClass()}>
        Ir al inicio
      </Link>
    </ArtPage>
  );
}

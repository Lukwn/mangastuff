import { useParams } from 'react-router';
import { PagePlaceholder } from '../../components/page-placeholder';

export function MangaPage() {
  const { mangaId } = useParams();
  return <PagePlaceholder title={`Manga #${mangaId ?? '?'}`} />;
}

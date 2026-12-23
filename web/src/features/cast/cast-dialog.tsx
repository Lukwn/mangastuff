import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Dialog } from '../../components/dialog';
import { ErrorBanner } from '../../components/feedback';
import type { CastMember } from '../home/anilist-client';
import { aniListIdQueryOptions } from '../home/recommendation-queries';
import { castQueryOptions } from './cast-queries';

const GRID = 'grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(7rem,1fr))]';

interface CastDialogProps {
  manga: { id: number; title: string; meta: readonly { key: string; value: string }[] };
  onClose: () => void;
}

/** Who is who, from AniList: names and portraits only, a description would give the story away. */
export function CastDialog({ manga, onClose }: CastDialogProps) {
  const queryClient = useQueryClient();
  const mediaId = useQuery(aniListIdQueryOptions(queryClient, manga, true));
  const cast = useQuery(castQueryOptions(mediaId.data ?? 0, Boolean(mediaId.data)));
  const failed = mediaId.isError ? mediaId : cast.isError ? cast : null;
  const members = cast.data ?? [];
  const groups = [
    { title: 'Protagonistas', members: members.filter((member) => member.role === 'MAIN') },
    { title: 'Secundarios', members: members.filter((member) => member.role !== 'MAIN') },
  ].filter((group) => group.members.length > 0);

  return (
    <Dialog title="Reparto" description={manga.title} width="48rem" onClose={onClose}>
      {failed ? (
        <ErrorBanner onRetry={() => void failed.refetch()}>No se pudo cargar el reparto: {failed.error.message}</ErrorBanner>
      ) : mediaId.isPending || cast.isLoading ? (
        <div className={GRID} aria-busy="true" aria-label="Cargando reparto">
          {Array.from({ length: 9 }, (_, index) => (
            <div key={index} className="skeleton aspect-[2/3]" />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <p className="text-sm text-muted">AniList no tiene el reparto de este manga.</p>
      ) : (
        <div className="space-y-7">
          {groups.map((group) => (
            <section key={group.title} className="space-y-3">
              <h3 className="text-sm font-bold">{group.title}</h3>
              <ul className={GRID}>
                {group.members.map((member) => (
                  <Portrait key={member.id} member={member} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Dialog>
  );
}

function Portrait({ member: { name, native, image } }: { member: CastMember }) {
  return (
    <li className="min-w-0">
      {image ? (
        <img src={image} alt="" loading="lazy" className="aspect-[2/3] w-full bg-raised object-cover" />
      ) : (
        <div aria-hidden="true" className="title flex aspect-[2/3] items-center justify-center bg-raised text-6xl text-muted">
          {name.charAt(0)}
        </div>
      )}
      <p className="mt-2 text-sm leading-snug font-bold wrap-anywhere">{name}</p>
      {native && <p className="text-[0.8125rem] leading-snug text-muted wrap-anywhere">{native}</p>}
    </li>
  );
}

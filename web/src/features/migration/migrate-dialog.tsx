import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { SwitchRow } from '../../components/controls';
import { Dialog } from '../../components/dialog';
import { ErrorBanner, LoadingText } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { MangaCover } from '../../components/manga-cover';
import { buttonClass } from '../../components/styles';
import type { MangaDetailFragment } from '../../graphql/generated/graphql';
import type { SourceManga } from '../browse/browse-queries';
import { mangaChaptersQueryOptions, useFetchMangaAndChapters } from '../manga/manga-queries';
import { useMigrateManga } from './migration-queries';
import { formatChapterNumbers, planMigration } from './migration-utils';

interface MigrateDialogProps {
  from: MangaDetailFragment;
  to: SourceManga;
  onClose: () => void;
}

/** Shows what moving to another source would do, and does it. */
export function MigrateDialog({ from, to, onClose }: MigrateDialogProps) {
  const navigate = useNavigate();
  const oldChapters = useQuery(mangaChaptersQueryOptions(from.id));
  const { mutate: fetchTarget, ...target } = useFetchMangaAndChapters(to.id);
  const migration = useMigrateManga();
  const [removeOld, setRemoveOld] = useState(true);

  // The search result has no chapters: they have to be read from the source.
  const fetched = useRef(false);
  useEffect(() => {
    if (fetched.current) return;
    fetched.current = true;
    fetchTarget();
  }, [fetchTarget]);

  const found = target.data?.fetchMangaAndChapters;
  const plan = useMemo(
    () => (found && oldChapters.data ? planMigration(oldChapters.data, found.chapters) : null),
    [found, oldChapters.data],
  );
  const error = target.error ?? oldChapters.error;
  const readBefore = oldChapters.data?.filter((chapter) => chapter.isRead).length ?? 0;
  const categories = from.categories.nodes.map((category) => category.name);

  return (
    <Dialog
      title="Cambiar de fuente"
      width="32rem"
      locked={migration.isPending}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={migration.isPending} className={buttonClass('ghost')}>
            Cancelar
          </button>
          <button
            type="button"
            disabled={!plan || !found || found.chapters.length === 0 || migration.isPending}
            onClick={() => {
              if (!plan || !found) return;
              migration.mutate(
                { from, to: found.manga, plan, removeOld },
                { onSuccess: () => void navigate(`/manga/${to.id}`, { replace: true }) },
              );
            }}
            className={buttonClass('primary')}
          >
            {migration.isPending ? 'Cambiando…' : 'Cambiar'}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-2xl bg-ground/60 p-4">
          <Side manga={from} source={from.source?.displayName ?? 'Fuente desinstalada'} />
          <Icon name="back" className="size-6 rotate-180 text-accent-text" />
          <Side manga={to} source={found?.manga.source?.displayName ?? '…'} />
        </div>

        {error ? (
          <ErrorBanner
            onRetry={() => {
              if (oldChapters.isError) void oldChapters.refetch();
              if (target.isError) fetchTarget();
            }}
          >
            No se pudieron obtener los capítulos: {error.message}
          </ErrorBanner>
        ) : !plan || !found ? (
          <LoadingText>Comparando los capítulos…</LoadingText>
        ) : (
          <>
            <ul className="space-y-2 text-sm text-soft">
              <Fact>
                {found.chapters.length} capítulos en la nueva fuente ({oldChapters.data?.length ?? 0} en la actual).
              </Fact>
              <Fact>
                {readBefore === 0
                  ? 'No tenías capítulos leídos.'
                  : `Se marcarán ${plan.read.length} como leídos (tenías ${readBefore}).`}
              </Fact>
              {categories.length > 0 && <Fact>Categorías: {categories.join(', ')}.</Fact>}
              {from.trackRecords.nodes.length > 0 && <Fact>Se mantiene el seguimiento en tus listas.</Fact>}
              {plan.missing.length > 0 && (
                <Fact warning>Leídos que no están en la nueva fuente: {formatChapterNumbers(plan.missing)}.</Fact>
              )}
              {from.downloadCount > 0 && (
                <Fact warning>Los {from.downloadCount} capítulos descargados en el servidor no se copian.</Fact>
              )}
            </ul>
            <SwitchRow label="Quitar el actual de la biblioteca" checked={removeOld} onChange={setRemoveOld} />
          </>
        )}

        {migration.isError && (
          <ErrorBanner>
            No se pudo terminar: {migration.error.message}. Puedes volver a intentarlo sin perder nada.
          </ErrorBanner>
        )}
      </div>
    </Dialog>
  );
}

function Side({ manga, source }: { manga: { title: string; thumbnailUrl?: string | null }; source: string }) {
  return (
    <div className="min-w-0 text-center">
      <MangaCover title={manga.title} thumbnailUrl={manga.thumbnailUrl} className="mx-auto w-20" />
      <p className="mt-2 line-clamp-2 text-[0.8125rem] leading-snug font-semibold">{manga.title}</p>
      <p className="truncate text-xs text-muted">{source}</p>
    </div>
  );
}

function Fact({ warning = false, children }: { warning?: boolean; children: ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <Icon name={warning ? 'alert' : 'check'} className={`mt-0.5 size-4 ${warning ? 'text-obi' : 'text-ok'}`} />
      <span className="min-w-0">{children}</span>
    </li>
  );
}

import { Dialog } from '../../components/dialog';
import { ErrorText } from '../../components/feedback';
import { buttonClass } from '../../components/styles';
import { useSetHidden } from './recommendation-queries';

/** Mangas marked as «No me interesa», to bring them back. */
export function HiddenMediaDialog({ hidden, onClose }: { hidden: ReadonlyMap<number, string>; onClose: () => void }) {
  const setHidden = useSetHidden();
  const items = [...hidden].sort((a, b) => a[1].localeCompare(b[1]));

  return (
    <Dialog title="No me interesan" description="No aparecen en Descubrir, ni aquí ni en la app." onClose={onClose}>
      {items.length === 0 ? (
        <p className="text-sm text-muted">No queda ninguno.</p>
      ) : (
        <ul className="divide-y divide-line">
          {items.map(([id, title]) => (
            <li key={id} className="flex items-center gap-3 py-2">
              <span className="min-w-0 flex-1 truncate text-sm font-medium" title={title}>
                {title}
              </span>
              <button
                type="button"
                aria-label={`Volver a mostrar ${title}`}
                onClick={() => setHidden.mutate({ id, title, hide: false })}
                className={buttonClass('secondary', 'sm')}
              >
                Volver a mostrar
              </button>
            </li>
          ))}
        </ul>
      )}
      {setHidden.isError && <ErrorText>No se pudo guardar: {setHidden.error.message}</ErrorText>}
    </Dialog>
  );
}

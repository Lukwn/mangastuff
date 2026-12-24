import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Dialog } from '../../components/dialog';
import { ErrorText } from '../../components/feedback';
import { buttonClass } from '../../components/styles';
import { updateSettingsQueryOptions } from '../library/update-exclusions';
import { BATCH_SIZES } from './chapter-batch';
import { useSetBatch } from './use-set-batch';

interface BatchDialogProps {
  mangaId: number;
  /** Size in use; 0 = off. */
  current: number;
  onClose: () => void;
}

export function BatchDialog({ mangaId, current, onClose }: BatchDialogProps) {
  const settings = useQuery(updateSettingsQueryOptions());
  const setBatch = useSetBatch(mangaId);
  const [size, setSize] = useState(current);
  const widens = settings.data?.excludeUnreadChapters || settings.data?.excludeNotStarted;

  return (
    <Dialog
      title="Juntar capítulos"
      description="No saldrá en «Nuevo» ni te avisará hasta que se junten los que elijas."
      width="25rem"
      locked={setBatch.isPending}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={setBatch.isPending} className={buttonClass('ghost')}>
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => setBatch.mutate(size, { onSuccess: onClose })}
            disabled={setBatch.isPending}
            className={buttonClass('primary')}
          >
            {setBatch.isPending ? 'Guardando…' : 'Guardar'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div role="radiogroup" aria-label="Capítulos a juntar" className="-mx-2">
          {[0, ...BATCH_SIZES].map((option) => (
            <label key={option} className="flex min-h-11 cursor-pointer items-center gap-3 px-2 transition-colors hover:bg-raised">
              <input
                type="radio"
                name="batch"
                checked={size === option}
                onChange={() => setSize(option)}
                className="checkbox"
              />
              <span className="text-[0.9375rem] font-medium">{option === 0 ? 'No juntar' : option}</span>
            </label>
          ))}
        </div>
        {widens && (
          <p className="text-sm text-muted">
            El servidor pasará a buscar capítulos también en las series con alguno sin leer.
          </p>
        )}
        {setBatch.isError && <ErrorText>No se pudo guardar: {setBatch.error.message}</ErrorText>}
      </div>
    </Dialog>
  );
}

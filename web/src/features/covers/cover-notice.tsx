import { NOTICE_ACTION_CLASS, Notice } from '../../components/notice';
import { useCoverNotice } from './use-set-cover';

/** «Portada cambiada», over whatever screen one lands on after choosing it. */
export function CoverNotice() {
  const { undo, failed, revert, dismiss } = useCoverNotice();
  if (failed) {
    return (
      <Notice text="No se pudo deshacer" onClose={dismiss}>
        {null}
      </Notice>
    );
  }
  if (!undo) return null;
  return (
    <Notice text="Portada cambiada">
      <button type="button" onClick={revert} className={NOTICE_ACTION_CLASS}>
        Deshacer
      </button>
    </Notice>
  );
}

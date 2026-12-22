import { useState } from 'react';
import { ErrorText } from '../../components/feedback';
import { buttonClass } from '../../components/styles';
import { type CodePurpose, codeLink } from '../auth/redeem-link';
import { formatExpiry } from './user-utils';

/** A link just created, to hand over: it cannot be seen again. */
export function CodeLink({ purpose, code, expiresAt }: { purpose: CodePurpose; code: string; expiresAt: string }) {
  const url = codeLink(window.location.origin, purpose, code);
  const [copied, setCopied] = useState<boolean | null>(null);
  const canShare = typeof navigator.share === 'function';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  // Rejects when the share sheet is dismissed: nothing to say about it.
  const share = () => void navigator.share({ url }).catch(() => undefined);

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        Solo sirve una vez y caduca el {formatExpiry(expiresAt)}. Cópialo ahora: no se puede volver a ver.
      </p>
      <input
        type="text"
        readOnly
        aria-label="Enlace"
        value={url}
        onFocus={(event) => event.target.select()}
        className="field"
      />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void copy()} className={buttonClass('primary')}>
          Copiar
        </button>
        {canShare && (
          <button type="button" onClick={share} className={buttonClass()}>
            Compartir
          </button>
        )}
        {copied && (
          <p role="status" className="text-sm text-ok">
            Enlace copiado.
          </p>
        )}
      </div>
      {copied === false && <ErrorText>No se pudo copiar. Selecciona el enlace y cópialo a mano.</ErrorText>}
    </div>
  );
}

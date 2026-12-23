import type { ReactNode } from 'react';
import { Icon } from '../../components/icon';

export const NOTICE_MS = 6000;
export const NOTICE_ACTION_CLASS =
  'font-semibold underline decoration-obi decoration-2 underline-offset-4 hover:text-obi';

/** A short message under the top edge, with what can be done about it. */
export function ClipNotice({
  text,
  children,
  onClose,
}: {
  text: string;
  /** The action (a button or a link with `NOTICE_ACTION_CLASS`). */
  children: ReactNode;
  /** For notices that stay until dismissed. */
  onClose?: () => void;
}) {
  return (
    <div
      role="status"
      className="fixed top-[calc(4.25rem+env(safe-area-inset-top))] right-0 z-40 flex items-center justify-between gap-4 bg-ground px-5 py-3.5 text-sm text-fg transition-opacity duration-200 max-sm:left-0 starting:opacity-0"
    >
      <span className="font-semibold">{text}</span>
      <span className="flex items-center gap-3">
        {children}
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Cerrar aviso" className="text-muted hover:text-fg">
            <Icon name="close" />
          </button>
        )}
      </span>
    </div>
  );
}

import { type ReactNode, useEffect, useId, useRef } from 'react';
import { liquidGlass } from '../lib/liquid-glass';
import { Icon } from './icon';
import { iconButtonClass } from './styles';

interface DialogProps {
  title: string;
  /** Line under the title. */
  description?: ReactNode;
  onClose: () => void;
  /** CSS width on screens where it is a centred card. */
  width?: string;
  /** While something is being saved: Esc and the backdrop do nothing. */
  locked?: boolean;
  /** Handles Esc before the dialog does; return true to keep it open. */
  onEscape?: () => boolean;
  /** Replaces the title bar. It must render an element with the given id as heading. */
  hero?: (titleId: string) => ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}

/**
 * Native <dialog> (focus trap, Esc and backdrop for free): bottom sheet on phones, centred
 * card elsewhere. Mount it to open it. Its body scrolls between a fixed title and footer.
 */
export function Dialog({
  title,
  description,
  onClose,
  width,
  locked = false,
  onEscape,
  hero,
  footer,
  children,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return liquidGlass(dialog);
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(event) => {
        if (locked || onEscape?.()) event.preventDefault();
      }}
      onClick={(event) => {
        if (event.target === ref.current && !locked) onClose(); // backdrop click
      }}
      aria-labelledby={titleId}
      className="sheet glass glass-thick"
      style={width ? ({ '--sheet-width': width } as React.CSSProperties) : undefined}
    >
      <div className="relative flex max-h-[inherit] flex-col">
        {!hero && (
          <div className="px-5 pt-5 pr-16 pb-4">
            <h2 id={titleId} className="text-xl leading-tight font-extrabold tracking-tight">
              {title}
            </h2>
            {description && <p className="mt-1 text-sm text-muted">{description}</p>}
          </div>
        )}
        <button
          type="button"
          onClick={onClose}
          disabled={locked}
          aria-label="Cerrar"
          className={iconButtonClass(hero ? 'glass' : 'ghost', 'absolute top-3 right-3 z-10 size-10 rounded-full')}
        >
          <Icon name="close" />
        </button>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {hero?.(titleId)}
          <div className="px-5 pb-5">{children}</div>
        </div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </dialog>
  );
}

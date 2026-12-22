import { type ReactNode, useEffect, useId, useRef } from 'react';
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
      className="sheet"
      style={width ? ({ '--sheet-width': width } as React.CSSProperties) : undefined}
    >
      <div className="relative flex max-h-[inherit] flex-col">
        {!hero && (
          <div className="px-5 pt-6 pr-18 pb-5 sm:px-7">
            <h2 id={titleId} className="title text-[3.25rem] text-balance">
              {title}
            </h2>
            {description && <p className="mt-2 text-sm text-muted">{description}</p>}
          </div>
        )}
        <button
          type="button"
          onClick={onClose}
          disabled={locked}
          aria-label="Cerrar"
          className={iconButtonClass(hero ? 'ink' : 'ghost', 'absolute top-0 right-0 z-10 size-14')}
        >
          <Icon name="close" />
        </button>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {hero?.(titleId)}
          <div className="px-5 pb-6 sm:px-7">{children}</div>
        </div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3 sm:px-7">{footer}</div>}
      </div>
    </dialog>
  );
}

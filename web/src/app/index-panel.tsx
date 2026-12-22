import { type ReactNode, useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { AccentPicker } from './accent-picker';

/** The rest of the site as the table of contents of a magazine, down the left edge. */
export function IndexPanel({
  children,
  note,
  onClose,
}: {
  children: ReactNode;
  /** Small print at the bottom. */
  note?: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
      aria-label="Más"
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-ground text-fg transition-[translate] duration-350 ease-out backdrop:bg-black/70 sm:right-auto sm:w-fit sm:min-w-[26rem] sm:border-r-3 sm:border-fg starting:-translate-x-full"
    >
      <div className="flex h-full flex-col overflow-y-auto overscroll-contain ps-(--edge-start) pe-(--gutter) pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <button type="button" onClick={onClose} className="h-10 self-end font-semibold text-soft hover:text-obi">
          Cerrar
        </button>
        <ul className="my-auto py-8">{children}</ul>
        <AccentPicker />
        {note && <p className="text-xs text-faint">{note}</p>}
      </div>
    </dialog>
  );
}

const ENTRY =
  'title flex w-full items-start gap-3 py-[0.09em] text-left text-[clamp(3.5rem,min(20vw,13dvh),6.5rem)] whitespace-nowrap transition-colors duration-150 hover:text-obi';

export function IndexLink({ to, onClick, children }: { to: string; onClick: () => void; children: ReactNode }) {
  return (
    <Link to={to} onClick={onClick} className={ENTRY}>
      {children}
    </Link>
  );
}

export function IndexButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={ENTRY}>
      {children}
    </button>
  );
}

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/icon';
import { iconButtonClass } from '../../components/styles';

/** What is not done every day, behind three dots. `children` gets how to close it. */
export function MoreMenu({ children }: { children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    // On a phone it may start under the navigation bar.
    menuRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-label="Más acciones"
        title="Más acciones"
        onClick={() => setOpen((value) => !value)}
        className={iconButtonClass('ghost', 'size-14')}
      >
        <Icon name="more" className="size-7" />
      </button>
      {open && (
        <div
          ref={menuRef}
          className="absolute top-full right-0 z-15 mt-2 w-72 scroll-mb-24 bg-fg py-2 text-ground md:right-auto md:left-0"
        >
          <ul>{children(() => setOpen(false))}</ul>
        </div>
      )}
    </div>
  );
}

export const MENU_ITEM =
  'flex min-h-11 w-full items-center px-5 text-left font-semibold hover:bg-obi focus-visible:-outline-offset-2 focus-visible:outline-ground disabled:opacity-50';

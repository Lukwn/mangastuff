// Class lists shared by <button>, <Link> and <a>, which cannot share a component.

export type ButtonVariant = 'primary' | 'secondary' | 'ink' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

const BASE =
  'inline-flex max-w-full shrink-0 items-center justify-center font-bold whitespace-nowrap transition-[background-color,color,scale] duration-150 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-fg text-ground hover:bg-obi',
  secondary: 'bg-raised text-soft hover:bg-hover hover:text-fg',
  /** Over artwork. */
  ink: 'bg-ground text-fg hover:bg-obi hover:text-ground',
  ghost: 'text-muted hover:bg-raised hover:text-fg',
  danger: 'bg-danger/12 text-danger hover:bg-danger/22',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-9 gap-1.5 px-3.5 text-[0.8125rem]',
  md: 'h-10 gap-2 px-4.5 text-sm',
  lg: 'h-14 gap-2.5 px-7 text-[1.0625rem]',
};

export function buttonClass(variant: ButtonVariant = 'secondary', size: ButtonSize = 'md', extra = ''): string {
  return `${BASE} ${VARIANTS[variant]} ${SIZES[size]} ${extra}`;
}

export function iconButtonClass(variant: ButtonVariant = 'ghost', extra = 'size-10'): string {
  return `${BASE} ${VARIANTS[variant]} ${extra}`;
}

/** Filter that is on or off: plain text, underlined when it is on. */
export function chipClass(active: boolean): string {
  return `inline-flex h-9 shrink-0 items-center gap-1.5 border-y-3 border-t-transparent px-1.5 text-sm font-semibold whitespace-nowrap transition-colors duration-150 ${
    active ? 'border-b-fg text-fg' : 'border-b-transparent text-muted hover:text-fg'
  }`;
}

/** Covers: three per row on a phone, as many as fit elsewhere. */
export const COVER_GRID =
  'grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(8.75rem,1fr))] sm:gap-x-4 sm:gap-y-7 xl:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] xl:gap-x-5';

/** Width of a cover inside a horizontal shelf. */
export const SHELF_ITEM = 'w-[7.25rem] shrink-0 snap-start sm:w-36 xl:w-40';

export const TEXT_LINK = 'font-semibold text-fg underline decoration-obi decoration-2 underline-offset-4 hover:text-obi';

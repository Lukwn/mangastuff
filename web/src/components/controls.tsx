import { type InputHTMLAttributes, type ReactNode, useState } from 'react';
import { Icon } from './icon';
import { buttonClass, chipClass } from './styles';

export function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className={chipClass(active)}>
      {children}
    </button>
  );
}

/** Text box that filters what is already on screen. `placeholder` is also its name. */
export function FilterInput({
  placeholder,
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { placeholder: string }) {
  return (
    <span className={`relative block min-w-0 ${className}`}>
      <Icon name="search" className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-faint" />
      <input type="search" aria-label={placeholder} placeholder={placeholder} {...props} className="field pl-10.5" />
    </span>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

/** A few exclusive options side by side. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  tabs = false,
  compact = false,
}: {
  options: readonly SegmentOption<T>[];
  /** Null when none applies. */
  value: T | null;
  onChange: (value: T) => void;
  label?: string;
  /** The options are views of the content below, not a setting. */
  tabs?: boolean;
  compact?: boolean;
}) {
  return (
    <div
      role={tabs ? 'tablist' : undefined}
      aria-label={label}
      className={`inline-grid auto-cols-fr grid-flow-col gap-0.5 rounded-full bg-raised p-1 ${compact ? 'text-xs' : 'w-full text-[0.8125rem]'}`}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role={tabs ? 'tab' : undefined}
            aria-selected={tabs ? active : undefined}
            aria-pressed={tabs ? undefined : active}
            onClick={() => onChange(option.value)}
            className={`rounded-full font-semibold transition-colors duration-150 ${compact ? 'px-2 py-0.5' : 'min-h-8 px-3 py-1 leading-tight'} ${
              active ? 'bg-edge text-fg shadow-rim' : 'text-muted hover:text-fg'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** Setting that applies at once or is saved with the form around it. */
export function SwitchRow({
  label,
  detail,
  checked,
  onChange,
}: {
  label: string;
  detail?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-4">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{label}</span>
        {detail && <span className="mt-0.5 block text-[0.8125rem] leading-snug text-muted">{detail}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="switch"
      />
    </label>
  );
}

/** Button that asks once more, in place, before doing something that loses data. */
export function ConfirmButton({
  question,
  onConfirm,
  busy = false,
  className,
  ariaLabel,
  children,
}: {
  question: string;
  onConfirm: () => void;
  busy?: boolean;
  className: string;
  ariaLabel?: string;
  children: ReactNode;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} aria-label={ariaLabel} title={ariaLabel} className={className}>
        {children}
      </button>
    );
  }
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-sm">
      <span className="text-muted">{question}</span>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          onConfirm();
          setAsking(false);
        }}
        className={buttonClass('danger', 'sm')}
      >
        Sí
      </button>
      <button type="button" onClick={() => setAsking(false)} className={buttonClass('secondary', 'sm')}>
        No
      </button>
    </span>
  );
}

/** Folded block with a title. */
export function Disclosure({
  title,
  count,
  open,
  onToggle,
  children,
}: {
  title: ReactNode;
  count?: ReactNode;
  open?: boolean;
  onToggle?: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <details
      open={open}
      onToggle={onToggle && ((event) => onToggle(event.currentTarget.open))}
      className="group/fold rounded-2xl bg-surface"
    >
      <summary className="flex min-h-12 list-none items-center gap-2.5 rounded-2xl px-4 text-sm font-semibold select-none hover:text-white">
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {count !== undefined && <span className="font-medium text-faint tabular-nums">{count}</span>}
        <Icon name="down" className="size-4.5 text-faint transition-transform duration-200 group-open/fold:rotate-180" />
      </summary>
      <div className="px-4 pt-1 pb-4">{children}</div>
    </details>
  );
}

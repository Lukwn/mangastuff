import type { InputHTMLAttributes, ReactNode } from 'react';

/** Page of its own for getting in: a big headline and, below it, what has to be filled in. */
export function AuthScreen({
  title,
  titleClass,
  intro,
  children,
}: {
  title: string;
  titleClass: string;
  intro: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="relative isolate flex min-h-dvh flex-col justify-center overflow-hidden px-6 py-10">
      <div className="mx-auto w-full max-w-sm">
        <h1 className={`title ${titleClass}`}>{title}</h1>
        <p className="mt-4 text-muted">{intro}</p>
        {children}
      </div>
    </div>
  );
}

export function AuthField({
  label,
  onChange,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> & {
  label: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-soft">{label}</span>
      <input required {...props} onChange={(event) => onChange(event.target.value)} className="field h-12" />
    </label>
  );
}

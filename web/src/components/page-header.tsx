import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon } from './icon';

export function BackLink({ to, children }: { to: string; children: string }) {
  return (
    <Link
      to={to}
      className="-ml-1.5 inline-flex h-9 items-center gap-1.5 rounded-lg px-1.5 text-sm font-medium text-muted transition-colors hover:text-fg"
    >
      <Icon name="back" className="size-4" />
      {children}
    </Link>
  );
}

/** Title of a page, with what can be done in it. */
export function PageHeader({
  title,
  count,
  back,
  children,
  actions,
}: {
  title: string;
  count?: number | undefined;
  back?: { to: string; label: string };
  /** Text under the title. */
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div>
      {back && (
        <div className="mb-1">
          <BackLink to={back.to}>{back.label}</BackLink>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="mr-auto min-w-0 text-[1.75rem] leading-tight font-extrabold tracking-tight sm:text-4xl">
          {title}
          {count !== undefined && (
            <span className="ml-2.5 text-lg font-medium tracking-normal text-faint tabular-nums sm:text-xl">{count}</span>
          )}
        </h1>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children && <div className="mt-2 max-w-[65ch] text-sm leading-relaxed text-muted">{children}</div>}
    </div>
  );
}

export function SectionTitle({
  as: Heading = 'h2',
  id,
  subtitle,
  action,
  children,
}: {
  as?: 'h2' | 'h3';
  id?: string;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <Heading id={id} className="text-lg leading-snug font-bold tracking-tight sm:text-xl">
          {children}
        </Heading>
        {subtitle && <p className="text-[0.8125rem] text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

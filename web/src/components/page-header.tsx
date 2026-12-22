import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon } from './icon';

export function BackLink({ to, children }: { to: string; children: string }) {
  return (
    <Link
      to={to}
      className="-ml-1.5 inline-flex h-9 items-center gap-1.5 px-1.5 text-sm font-medium text-muted transition-colors hover:text-fg"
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
      <div className="flex flex-wrap items-end gap-x-6 gap-y-5">
        <h1 className="mr-auto min-w-0 title text-[4rem] text-balance sm:text-8xl">
          {title}
          {count !== undefined && (
            <span className="ml-[0.18em] text-[0.45em] tracking-normal text-faint">{count}</span>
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
    <div className="flex items-end justify-between gap-4">
      <div className="min-w-0">
        <Heading id={id} className="title text-[2.5rem] text-balance sm:text-[3.5rem]">
          {children}
        </Heading>
        {subtitle && <p className="mt-1.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

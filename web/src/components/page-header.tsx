import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ArtStrip } from './art-strip';
import { Icon } from './icon';
import { usePageArt } from './page-art';
import { buttonClass } from './styles';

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

/** Shared by the strip and what holds its room while the library loads. */
const STRIP = 'max-sm:hidden h-[clamp(14rem,34svh,19rem)]';

/** Title of a page, with what can be done in it. From `sm` up it is cut out of a strip of art. */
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
  const { cover, pending } = usePageArt();
  const art = cover !== null || pending;
  return (
    <div className={art ? 'relative sm:-mt-(--page-top)' : undefined}>
      {cover !== null ? (
        <ArtStrip cover={cover} className={STRIP} />
      ) : (
        pending && <div aria-hidden="true" className={STRIP} />
      )}
      {back && (
        <div className={art ? 'mb-1 sm:hidden' : 'mb-1'}>
          <BackLink to={back.to}>{back.label}</BackLink>
        </div>
      )}
      {back && art && (
        <Link
          to={back.to}
          className={buttonClass('ink', 'sm', 'absolute top-[calc(env(safe-area-inset-top)+0.75rem)] right-0 max-sm:hidden')}
        >
          <Icon name="back" className="size-4" />
          {back.label}
        </Link>
      )}
      <div className={`flex flex-wrap items-end gap-x-6 gap-y-5 ${art ? 'relative sm:-mt-[5.4rem]' : ''}`}>
        <h1
          className={`mr-auto min-w-0 title text-[4rem] text-balance sm:text-8xl ${
            art ? 'w-fit sm:-ms-(--edge-start) sm:bg-ground sm:ps-(--edge-start) sm:pe-[0.16em] sm:pt-[0.14em]' : ''
          }`}
        >
          {title}
          {count !== undefined && (
            <span className="ml-[0.18em] text-[0.45em] tracking-normal text-faint">{count}</span>
          )}
        </h1>
        {actions && (
          // With art, a notch cut out of its bottom right corner.
          <div
            className={`flex flex-wrap items-center gap-2 ${
              art ? 'sm:-me-(--edge-end) sm:self-end sm:bg-ground sm:ps-3 sm:pe-(--edge-end) sm:pt-3' : ''
            }`}
          >
            {actions}
          </div>
        )}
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

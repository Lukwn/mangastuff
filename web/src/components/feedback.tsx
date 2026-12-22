import type { ReactNode } from 'react';
import { Icon, type IconName } from './icon';
import { COVER_GRID, SHELF_ITEM, buttonClass } from './styles';

/** Something failed but the rest of the page is still there. */
export function ErrorBanner({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger">
      <Icon name="alert" />
      <span className="min-w-0 flex-1 basis-52">{children}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className={buttonClass('danger', 'sm')}>
          Reintentar
        </button>
      )}
    </div>
  );
}

/** One-line error next to what caused it. */
export function ErrorText({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-sm text-danger">
      {children}
    </p>
  );
}

/** Takes the place of the content: nothing here, or nothing could be loaded. */
export function EmptyState({
  icon,
  title,
  detail,
  children,
}: {
  icon: IconName;
  title: string;
  detail?: ReactNode;
  /** What can be done about it. */
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-4 py-16 text-center">
      <span className="mb-4 flex size-14 items-center justify-center rounded-full bg-raised text-muted">
        <Icon name={icon} className="size-6" />
      </span>
      <p className="text-base font-bold text-balance">{title}</p>
      {detail && <p className="mt-1 max-w-md text-sm text-balance text-muted">{detail}</p>}
      {children && <div className="mt-5 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}

export function LoadingText({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="flex items-center gap-3 text-sm text-muted">
      <Spinner />
      {children}
    </p>
  );
}

export function Spinner({ className = 'size-4' }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 animate-spin rounded-full border-2 border-white/15 border-t-accent-text ${className}`}
    />
  );
}

function CoverSkeleton() {
  return (
    <div>
      <div className="skeleton aspect-[2/3] rounded-cover" />
      <div className="skeleton mt-2.5 h-3 w-4/5 rounded-full" />
    </div>
  );
}

export function CoverGridSkeleton({ label }: { label: string }) {
  return (
    <div className={COVER_GRID} aria-busy="true" aria-label={label}>
      {Array.from({ length: 18 }, (_, index) => (
        <CoverSkeleton key={index} />
      ))}
    </div>
  );
}

export function ShelfSkeleton() {
  return (
    <div className="bleed flex gap-3 overflow-hidden sm:gap-4" aria-busy="true">
      {Array.from({ length: 10 }, (_, index) => (
        <div key={index} className={SHELF_ITEM}>
          <CoverSkeleton />
        </div>
      ))}
    </div>
  );
}

/** End of an infinite list: loading, retry, load more or nothing left. */
export function LoadMore({
  hasNextPage,
  isFetching,
  isError,
  onLoad,
}: {
  hasNextPage: boolean;
  isFetching: boolean;
  isError: boolean;
  onLoad: () => void;
}) {
  if (isError) {
    return (
      <button type="button" onClick={onLoad} className={buttonClass('danger')}>
        Error al cargar más · Reintentar
      </button>
    );
  }
  if (isFetching) return <LoadingText>Cargando más…</LoadingText>;
  if (hasNextPage) {
    return (
      <button type="button" onClick={onLoad} className={buttonClass()}>
        Cargar más
      </button>
    );
  }
  return <p className="text-sm text-faint">No hay más resultados.</p>;
}

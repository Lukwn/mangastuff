import type { ReactNode } from 'react';

interface PagePlaceholderProps {
  title: string;
  children?: ReactNode;
}

/** Temporary body for screens that are scaffolded but not built yet. */
export function PagePlaceholder({ title, children }: PagePlaceholderProps) {
  return (
    <section className="space-y-2">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="text-sm text-neutral-500">Pendiente de implementar.</p>
      {children}
    </section>
  );
}

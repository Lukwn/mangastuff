import { memo } from 'react';
import type { ExtensionItemFragment } from '../../graphql/generated/graphql';
import { SourceIcon } from '../browse/source-icon';
import { languageLabel } from '../browse/source-utils';
import { type ExtensionAction, useIsExtensionBusy, useUpdateExtension } from './extension-queries';

const BUSY_LABELS: Record<ExtensionAction, string> = {
  install: 'Instalando…',
  update: 'Actualizando…',
  uninstall: 'Desinstalando…',
};

interface ExtensionRowProps {
  extension: ExtensionItemFragment;
  /** Store badge (e.g. "KEI"), shown only when there is more than one store. */
  storeBadge: string | null;
}

export const ExtensionRow = memo(function ExtensionRow({ extension, storeBadge }: ExtensionRowProps) {
  const mutation = useUpdateExtension(extension.pkgName);
  const busy = useIsExtensionBusy(extension.pkgName);
  const run = (action: ExtensionAction) => mutation.mutate(action);

  return (
    <li
      data-testid="extension-row"
      data-pkg={extension.pkgName}
      className="[contain-intrinsic-size:auto_4rem] [content-visibility:auto]"
    >
      <div className="flex items-center gap-3 px-3 py-2.5">
        <SourceIcon name={extension.name} iconUrl={extension.iconUrl} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-neutral-100">{extension.name}</p>
          <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-neutral-500">
            <span>{languageLabel(extension.lang)}</span>
            <span aria-hidden="true">·</span>
            <span>v{extension.versionName}</span>
            {storeBadge && <Badge>{storeBadge}</Badge>}
            {extension.contentWarning === 'NSFW' && <Badge tone="warn">+18</Badge>}
            {extension.contentWarning === 'MIXED' && (
              <Badge tone="warn" title="Incluye contenido +18">
                +18 parcial
              </Badge>
            )}
            {extension.isObsolete && (
              <Badge tone="danger" title="Ya no está en ningún repositorio">
                Obsoleta
              </Badge>
            )}
          </p>
          {mutation.isError && !busy && (
            <p role="alert" className="mt-0.5 text-xs text-red-400">
              Error: {mutation.error.message}
            </p>
          )}
        </div>
        <div className="flex shrink-0 gap-1.5">
          {busy ? (
            <span className="px-3 py-1.5 text-sm text-neutral-400" role="status">
              {mutation.variables ? BUSY_LABELS[mutation.variables] : BUSY_LABELS.update}
            </span>
          ) : extension.isInstalled ? (
            <>
              {extension.hasUpdate && (
                <ActionButton primary onClick={() => run('update')}>
                  Actualizar
                </ActionButton>
              )}
              <ActionButton onClick={() => run('uninstall')} label={`Desinstalar ${extension.name}`}>
                Desinstalar
              </ActionButton>
            </>
          ) : (
            <ActionButton primary onClick={() => run('install')} label={`Instalar ${extension.name}`}>
              Instalar
            </ActionButton>
          )}
        </div>
      </div>
    </li>
  );
});

function ActionButton({
  primary = false,
  onClick,
  label,
  children,
}: {
  primary?: boolean;
  onClick: () => void;
  label?: string;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`rounded-md px-2.5 py-1.5 text-xs transition-colors sm:px-3 sm:text-sm ${
        primary
          ? 'bg-neutral-100 font-medium text-black hover:bg-white'
          : 'border border-neutral-800 text-neutral-300 hover:border-neutral-600 hover:text-white'
      }`}
    >
      {children}
    </button>
  );
}

function Badge({
  tone = 'neutral',
  title,
  children,
}: {
  tone?: 'neutral' | 'warn' | 'danger';
  title?: string;
  children: string;
}) {
  const colors = {
    neutral: 'border-neutral-700 text-neutral-400',
    warn: 'border-amber-900 text-amber-400',
    danger: 'border-red-900 text-red-400',
  }[tone];
  return (
    <span title={title} className={`rounded border px-1 text-[0.6875rem] leading-4 ${colors}`}>
      {children}
    </span>
  );
}

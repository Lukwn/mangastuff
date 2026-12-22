import { memo } from 'react';
import type { ExtensionItemFragment } from '../../graphql/generated/graphql';
import { Spinner } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { buttonClass, iconButtonClass } from '../../components/styles';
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
      className="rounded-2xl bg-surface [contain-intrinsic-size:auto_4.25rem] [content-visibility:auto]"
    >
      <div className="flex items-center gap-3.5 p-3">
        <SourceIcon name={extension.name} iconUrl={extension.iconUrl} size="size-11" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.9375rem] font-semibold">{extension.name}</p>
          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[0.8125rem] text-muted">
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
            <p role="alert" className="mt-0.5 text-[0.8125rem] text-danger">
              Error: {mutation.error.message}
            </p>
          )}
        </div>
        <div className="flex shrink-0 gap-1.5">
          {busy ? (
            <span className="flex items-center gap-2 px-2 text-[0.8125rem] text-muted" role="status">
              <Spinner />
              {mutation.variables ? BUSY_LABELS[mutation.variables] : BUSY_LABELS.update}
            </span>
          ) : extension.isInstalled ? (
            <>
              {extension.hasUpdate && (
                <button type="button" onClick={() => run('update')} className={buttonClass('primary', 'sm')}>
                  Actualizar
                </button>
              )}
              <button
                type="button"
                onClick={() => run('uninstall')}
                aria-label={`Desinstalar ${extension.name}`}
                title="Desinstalar"
                className={iconButtonClass('ghost', 'size-9 hover:text-danger')}
              >
                <Icon name="trash" className="size-4.5" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => run('install')}
              aria-label={`Instalar ${extension.name}`}
              className={buttonClass('secondary', 'sm')}
            >
              Instalar
            </button>
          )}
        </div>
      </div>
    </li>
  );
});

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
    neutral: 'bg-raised text-muted',
    warn: 'bg-obi/12 text-obi',
    danger: 'bg-danger/12 text-danger',
  }[tone];
  return (
    <span title={title} className={`rounded-md px-1.5 text-[0.6875rem] leading-4.5 font-semibold ${colors}`}>
      {children}
    </span>
  );
}

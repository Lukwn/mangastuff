import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ConfirmButton } from '../../components/controls';
import { ErrorBanner, LoadingText } from '../../components/feedback';
import { NoPermission } from '../../components/no-permission';
import { PageHeader, SectionTitle } from '../../components/page-header';
import { buttonClass } from '../../components/styles';
import { useCan, useUserId } from '../../lib/permissions';
import { InviteDialog } from './invite-dialog';
import { UserDialog } from './user-dialog';
import { type UserCode, useRevokeCode, userCodesQueryOptions, usersQueryOptions } from './user-queries';
import { formatExpiry, permissionSummary } from './user-utils';

/** Accounts, invitations and password links. */
export function UsersPage() {
  if (!useCan('MANAGE_USERS')) {
    return <NoPermission detail="Las cuentas las gestiona quien administra el servidor." />;
  }
  return <Users />;
}

function Users() {
  const users = useQuery(usersQueryOptions());
  const codes = useQuery(userCodesQueryOptions());
  const userId = useUserId();
  const [inviting, setInviting] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  // Looked up each time, so that the dialog shows what has just been saved.
  const editing = users.data?.find((account) => account.id === editingId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Usuarios"
        actions={
          <button type="button" onClick={() => setInviting(true)} className={buttonClass('primary', 'sm')}>
            Invitar
          </button>
        }
      />

      <div className="space-y-10 lg:grid lg:grid-cols-[minmax(0,1fr)_27rem] lg:items-start lg:gap-x-16 lg:space-y-0">
        <section aria-label="Cuentas" className="min-w-0">
          {users.isPending ? (
            <LoadingText>Cargando cuentas…</LoadingText>
          ) : users.isError ? (
            <ErrorBanner onRetry={() => void users.refetch()}>
              No se pudieron cargar las cuentas: {users.error.message}
            </ErrorBanner>
          ) : (
            <ul className="space-y-1">
              {users.data.map((account) => (
                <li key={account.id} className="flex items-center gap-3 panel p-4">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">
                      {account.username}
                      {account.id === userId && <span className="ml-2 text-sm font-medium text-faint">Tú</span>}
                    </p>
                    <p className="text-[0.8125rem] text-muted">
                      {permissionSummary(account.roles, account.permissions)}
                    </p>
                  </div>
                  {!account.roles.includes('ADMIN') && (
                    <button
                      type="button"
                      onClick={() => setEditingId(account.id)}
                      aria-label={`Cambiar ${account.username}`}
                      className={buttonClass('secondary', 'sm')}
                    >
                      Cambiar
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <PendingCodes codes={codes.data} error={codes.error} retry={() => void codes.refetch()} />
      </div>

      {inviting && <InviteDialog onClose={() => setInviting(false)} />}
      {editing && <UserDialog key={editing.id} account={editing} onClose={() => setEditingId(null)} />}
    </div>
  );
}

function PendingCodes({
  codes,
  error,
  retry,
}: {
  codes: readonly UserCode[] | undefined;
  error: Error | null;
  retry: () => void;
}) {
  const revoke = useRevokeCode();

  return (
    <section aria-labelledby="codes-heading" className="space-y-4">
      <SectionTitle id="codes-heading">Enlaces pendientes</SectionTitle>
      {revoke.isError && <ErrorBanner>No se pudo anular el enlace: {revoke.error.message}</ErrorBanner>}
      {error ? (
        <ErrorBanner onRetry={retry}>No se pudieron cargar los enlaces: {error.message}</ErrorBanner>
      ) : !codes ? (
        <LoadingText>Cargando enlaces…</LoadingText>
      ) : codes.length === 0 ? (
        <p className="text-sm text-muted">No hay ninguno sin usar.</p>
      ) : (
        <ul className="space-y-1">
          {codes.map((code) => {
            const name =
              code.purpose === 'REGISTRATION' ? 'Invitación' : `Contraseña de ${code.user?.username ?? 'una cuenta'}`;
            return (
              <li key={code.id} className="flex flex-wrap items-center gap-3 panel p-4">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="truncate font-semibold">{name}</p>
                  <p className="text-[0.8125rem] text-muted">
                    {code.purpose === 'REGISTRATION' && `${permissionSummary([], code.permissions ?? [])} · `}
                    Caduca el {formatExpiry(code.expiresAt)}
                  </p>
                </div>
                <ConfirmButton
                  question="¿Anular?"
                  ariaLabel={`Anular: ${name}`}
                  busy={revoke.isPending}
                  onConfirm={() => revoke.mutate(code.id)}
                  className={buttonClass('secondary', 'sm')}
                >
                  Anular
                </ConfirmButton>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

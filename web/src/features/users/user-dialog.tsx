import { useState } from 'react';
import { Dialog } from '../../components/dialog';
import { ErrorText } from '../../components/feedback';
import { buttonClass } from '../../components/styles';
import { CodeLink } from './code-link';
import { PermissionSwitches } from './permission-switches';
import { type Account, useCreateRecovery, useUpdateUser } from './user-queries';
import { permissionsFrom, togglesFrom } from './user-utils';

/** Permissions of an account and a link to change its password. */
export function UserDialog({ account, onClose }: { account: Account; onClose: () => void }) {
  const update = useUpdateUser();
  const recovery = useCreateRecovery();
  const [toggles, setToggles] = useState(() => togglesFrom(account.permissions));
  const saved = togglesFrom(account.permissions);
  const dirty = toggles.downloads !== saved.downloads || toggles.extensions !== saved.extensions;

  return (
    <Dialog title={account.username} onClose={onClose} width="26rem">
      <div className="space-y-6">
        <PermissionSwitches
          value={toggles}
          onChange={(next) => {
            update.reset();
            setToggles(next);
          }}
        />
        {update.isError && <ErrorText>No se pudieron guardar los permisos: {update.error.message}</ErrorText>}
        {update.isSuccess && !dirty && (
          <p role="status" className="text-sm text-ok">
            Guardado. Tardará hasta 5 minutos en notarse en sus dispositivos.
          </p>
        )}
        <button
          type="button"
          disabled={!dirty || update.isPending}
          onClick={() =>
            update.mutate({ userId: account.id, permissions: permissionsFrom(toggles, account.permissions) })
          }
          className={buttonClass('primary', 'md', 'w-full')}
        >
          {update.isPending ? 'Guardando…' : 'Guardar permisos'}
        </button>
      </div>

      <div className="mt-8 space-y-3">
        <h3 className="font-bold">Contraseña</h3>
        {recovery.data ? (
          <CodeLink purpose="RECOVERY" code={recovery.data.code} expiresAt={recovery.data.expiresAt} />
        ) : (
          <>
            {recovery.isError && <ErrorText>No se pudo crear el enlace: {recovery.error.message}</ErrorText>}
            <button
              type="button"
              disabled={recovery.isPending}
              onClick={() => recovery.mutate(account.id)}
              className={buttonClass('secondary', 'md', 'w-full')}
            >
              {recovery.isPending ? 'Creando…' : 'Crear enlace para cambiar la contraseña'}
            </button>
          </>
        )}
      </div>
    </Dialog>
  );
}

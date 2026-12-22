import { useState } from 'react';
import { Dialog } from '../../components/dialog';
import { ErrorText } from '../../components/feedback';
import { buttonClass } from '../../components/styles';
import { CodeLink } from './code-link';
import { PermissionSwitches } from './permission-switches';
import { useCreateInvitation } from './user-queries';
import { NO_TOGGLES, permissionsFrom } from './user-utils';

export function InviteDialog({ onClose }: { onClose: () => void }) {
  const invite = useCreateInvitation();
  const [toggles, setToggles] = useState(NO_TOGGLES);

  return (
    <Dialog
      title="Invitar"
      description="Quien abra el enlace elegirá su nombre y su contraseña."
      onClose={onClose}
      width="26rem"
    >
      {invite.data ? (
        <CodeLink purpose="REGISTRATION" code={invite.data.code} expiresAt={invite.data.expiresAt} />
      ) : (
        <div className="space-y-6">
          <PermissionSwitches value={toggles} onChange={setToggles} />
          {invite.isError && <ErrorText>No se pudo crear el enlace: {invite.error.message}</ErrorText>}
          <button
            type="button"
            disabled={invite.isPending}
            onClick={() => invite.mutate(permissionsFrom(toggles))}
            className={buttonClass('primary', 'md', 'w-full')}
          >
            {invite.isPending ? 'Creando…' : 'Crear enlace'}
          </button>
        </div>
      )}
    </Dialog>
  );
}

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { Dialog } from '../../components/dialog';
import { ErrorText } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { buttonClass } from '../../components/styles';
import {
  ChangePasswordDocument,
  CurrentUserDocument,
  SetPasswordDocument,
} from '../../graphql/generated/graphql';
import { loginWithCredentials, useAuthStore, verifyCredentials } from '../../lib/auth';
import { execute } from '../../lib/graphql-client';
import { useCan, useUserId } from '../../lib/permissions';
import { queryKeys } from '../../lib/query-keys';
import { MIN_PASSWORD_LENGTH, adminPasswordProblem, newPasswordProblem } from './password';

/** Suwayomi's built-in account: its password lives in server.conf. */
const ADMIN_ID = 1;

/** Shows who is signed in, changes the password and signs out; for administrators, the accounts. */
export function AccountDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const clearAuth = useAuthStore((state) => state.clearAuth);
  const setAuthRequired = useAuthStore((state) => state.setAuthRequired);

  const isAdmin = useUserId() === ADMIN_ID;
  const canManageUsers = useCan('MANAGE_USERS');

  const account = useQuery({
    queryKey: queryKeys.currentUser,
    queryFn: async ({ signal }) => (await execute(CurrentUserDocument, undefined, { signal })).user,
    staleTime: 60_000,
  });

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const username = account.data?.username ?? '';

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || !username) return;

    setError(null);
    setSuccess(null);

    const problem =
      newPasswordProblem(newPassword, confirmPassword) ??
      (isAdmin ? adminPasswordProblem(newPassword) : null) ??
      (newPassword === currentPassword ? 'La nueva contraseña debe ser distinta de la actual.' : null);
    if (problem) {
      setError(problem);
      return;
    }

    setSaving(true);
    try {
      if (isAdmin) {
        // Applied a moment later and the session stays valid: signing in again would fail.
        await verifyCredentials(username, currentPassword);
        await execute(ChangePasswordDocument, { password: newPassword });
      } else {
        // Ends every session of the account, this one included.
        await execute(SetPasswordDocument, { oldPassword: currentPassword, newPassword });
        await loginWithCredentials(username, newPassword);
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccess('Contraseña actualizada.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo cambiar la contraseña.';
      setError(message === 'The old password is incorrect' ? 'La contraseña actual no es correcta.' : message);
    } finally {
      setSaving(false);
    }
  };

  const logout = () => {
    clearAuth();
    queryClient.clear();
    setAuthRequired(true);
    onClose();
  };

  return (
    <Dialog
      title="Mi cuenta"
      description={account.isPending ? 'Cargando…' : username ? `Usuario: ${username}` : 'No se pudo obtener el usuario.'}
      onClose={onClose}
      width="26rem"
    >
      <form onSubmit={(event) => void onSubmit(event)} className="space-y-4">
        <h3 className="font-bold">Cambiar contraseña</h3>
        <PasswordField
          label="Contraseña actual"
          autoComplete="current-password"
          value={currentPassword}
          onChange={setCurrentPassword}
        />
        <PasswordField
          label="Nueva contraseña"
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          value={newPassword}
          onChange={setNewPassword}
        />
        <PasswordField
          label="Repetir nueva contraseña"
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          value={confirmPassword}
          onChange={setConfirmPassword}
        />

        {error && <ErrorText>{error}</ErrorText>}
        {success && (
          <p role="status" className="text-sm text-ok">
            {success}
          </p>
        )}

        <button
          type="submit"
          disabled={saving || account.isPending || !username}
          className={buttonClass('primary', 'md', 'w-full')}
        >
          {saving ? 'Guardando…' : 'Guardar contraseña'}
        </button>
      </form>

      {canManageUsers && (
        <Link to="/users" onClick={onClose} className={buttonClass('secondary', 'md', 'mt-8 w-full')}>
          Usuarios
        </Link>
      )}

      <button type="button" onClick={logout} className={buttonClass('danger', 'md', `${canManageUsers ? 'mt-2' : 'mt-8'} w-full`)}>
        <Icon name="logout" />
        Cerrar sesión
      </button>
    </Dialog>
  );
}

function PasswordField({
  label,
  autoComplete,
  minLength,
  value,
  onChange,
}: {
  label: string;
  autoComplete: 'current-password' | 'new-password';
  minLength?: number;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-soft">{label}</span>
      <input
        type="password"
        required
        minLength={minLength}
        autoComplete={autoComplete}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="field"
      />
    </label>
  );
}

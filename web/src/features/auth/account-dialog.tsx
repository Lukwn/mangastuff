import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Dialog } from '../../components/dialog';
import { ErrorText } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { buttonClass } from '../../components/styles';
import { AccountSettingsDocument, ChangePasswordDocument } from '../../graphql/generated/graphql';
import { loginWithCredentials, useAuthStore, verifyCredentials } from '../../lib/auth';
import { execute } from '../../lib/graphql-client';
import { queryKeys } from '../../lib/query-keys';

const MIN_PASSWORD_LENGTH = 8;

/**
 * Shows the current username, lets the user change the password (persisted in Suwayomi's
 * server.conf), and provides a logout button.
 */
export function AccountDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const clearAuth = useAuthStore((state) => state.clearAuth);
  const setAuthRequired = useAuthStore((state) => state.setAuthRequired);

  const settings = useQuery({
    queryKey: queryKeys.accountSettings,
    queryFn: async ({ signal }) => (await execute(AccountSettingsDocument, undefined, { signal })).settings,
    staleTime: 60_000,
  });

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const username = settings.data?.authUsername ?? '';

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || !username) return;

    setError(null);
    setSuccess(null);

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setError(`La nueva contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Las contraseñas nuevas no coinciden.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('La nueva contraseña debe ser distinta de la actual.');
      return;
    }

    setSaving(true);
    try {
      await verifyCredentials(username, currentPassword);
      await execute(ChangePasswordDocument, { password: newPassword });
      await loginWithCredentials(username, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccess('Contraseña actualizada.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar la contraseña.');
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
      description={settings.isPending ? 'Cargando…' : username ? `Usuario: ${username}` : 'No se pudo obtener el usuario.'}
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
          disabled={saving || settings.isPending || !username}
          className={buttonClass('primary', 'md', 'w-full')}
        >
          {saving ? 'Guardando…' : 'Guardar contraseña'}
        </button>
      </form>

      <button type="button" onClick={logout} className={buttonClass('danger', 'md', 'mt-8 w-full')}>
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

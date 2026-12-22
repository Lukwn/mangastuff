import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { AccountSettingsDocument, ChangePasswordDocument } from '../../graphql/generated/graphql';
import { loginWithCredentials, useAuthStore, verifyCredentials } from '../../lib/auth';
import { execute } from '../../lib/graphql-client';
import { queryKeys } from '../../lib/query-keys';

interface AccountDialogProps {
  open: boolean;
  onClose: () => void;
}

const MIN_PASSWORD_LENGTH = 8;

/**
 * Account dialog on a native <dialog> (bottom sheet on mobile, centered modal on desktop).
 * Shows the current username, lets the user change the password (persisted in Suwayomi's
 * server.conf), and provides a logout button.
 */
export function AccountDialog({ open, onClose }: AccountDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const queryClient = useQueryClient();
  const clearAuth = useAuthStore((state) => state.clearAuth);
  const setAuthRequired = useAuthStore((state) => state.setAuthRequired);

  const settings = useQuery({
    queryKey: queryKeys.accountSettings,
    queryFn: async ({ signal }) => (await execute(AccountSettingsDocument, undefined, { signal })).settings,
    enabled: open,
    staleTime: 60_000,
  });

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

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
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
      aria-labelledby="account-dialog-title"
      className="m-0 mt-auto w-full max-w-none rounded-t-2xl rounded-b-none border border-x-0 border-b-0 border-neutral-800 bg-neutral-950 p-0 pb-[env(safe-area-inset-bottom)] text-neutral-100 backdrop:bg-black/75 sm:m-auto sm:w-[min(26rem,calc(100vw-2rem))] sm:rounded-xl sm:border sm:pb-0"
    >
      <div className="space-y-5 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="account-dialog-title" className="text-lg font-semibold">
              Mi cuenta
            </h2>
            <p className="text-sm text-neutral-400">
              {settings.isPending ? 'Cargando…' : username ? `Usuario: ${username}` : 'No se pudo obtener el usuario.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-neutral-400 hover:bg-neutral-900 hover:text-white"
          >
            ✕
          </button>
        </div>

        <form onSubmit={(event) => void onSubmit(event)} className="space-y-3">
          <h3 className="text-xs font-medium tracking-wide text-neutral-500 uppercase">Cambiar contraseña</h3>

          <label className="block space-y-1">
            <span className="text-xs text-neutral-400">Contraseña actual</span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              className="w-full rounded-md border border-neutral-800 bg-black px-3 py-2 text-sm text-neutral-100 focus:border-neutral-500 focus:outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs text-neutral-400">Nueva contraseña</span>
            <input
              type="password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              className="w-full rounded-md border border-neutral-800 bg-black px-3 py-2 text-sm text-neutral-100 focus:border-neutral-500 focus:outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs text-neutral-400">Repetir nueva contraseña</span>
            <input
              type="password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              className="w-full rounded-md border border-neutral-800 bg-black px-3 py-2 text-sm text-neutral-100 focus:border-neutral-500 focus:outline-none"
            />
          </label>

          {error && (
            <p role="alert" className="text-sm text-red-400">
              {error}
            </p>
          )}
          {success && (
            <p role="status" className="text-sm text-emerald-400">
              {success}
            </p>
          )}

          <button
            type="submit"
            disabled={saving || settings.isPending || !username}
            className="w-full rounded-md bg-neutral-100 px-4 py-2 text-sm font-medium text-black hover:bg-white disabled:opacity-50"
          >
            {saving ? 'Guardando…' : 'Guardar contraseña'}
          </button>
        </form>

        <nav aria-label="Más páginas" className="flex flex-wrap gap-x-5 gap-y-2 border-t border-neutral-900 pt-3">
          {[
            { to: '/downloads', label: 'Descargas' },
            { to: '/history', label: 'Historial' },
            { to: '/tracking', label: 'Seguimiento' },
          ].map(({ to, label }) => (
            <Link key={to} to={to} onClick={onClose} className="text-sm text-neutral-300 underline hover:text-white">
              {label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center justify-between border-t border-neutral-900 pt-3">
          <button
            type="button"
            onClick={logout}
            className="rounded-md border border-red-900/60 px-3 py-1.5 text-sm text-red-300 hover:bg-red-950/60 hover:text-red-200"
          >
            Cerrar sesión
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-3 py-1.5 text-sm text-neutral-300 hover:bg-neutral-900 hover:text-white"
          >
            Cerrar
          </button>
        </div>
      </div>
    </dialog>
  );
}

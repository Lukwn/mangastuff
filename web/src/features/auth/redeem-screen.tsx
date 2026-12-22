import { useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { ErrorText } from '../../components/feedback';
import { TEXT_LINK, buttonClass } from '../../components/styles';
import { redeemInvitation, redeemRecovery, useAuthStore } from '../../lib/auth';
import { AuthField, AuthScreen } from './auth-screen';
import { MIN_PASSWORD_LENGTH, newPasswordProblem } from './password';
import { type CodePurpose, codeFromHash } from './redeem-link';

const TITLE_CLASS = 'text-[5.5rem] text-balance';

/**
 * Where an invitation or a password link lands. It lives outside the router, and leaves by
 * loading `/` afresh: that drops the code from the address and whatever was in memory.
 */
export function RedeemScreen({ purpose }: { purpose: CodePurpose }) {
  const queryClient = useQueryClient();
  const hasSession = useAuthStore((state) => state.accessToken !== null);
  const [code] = useState(() => codeFromHash(window.location.hash));
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const registering = purpose === 'REGISTRATION';
  const title = registering ? 'Crea tu cuenta' : 'Nueva contraseña';

  if (!code) {
    return (
      <AuthScreen title={title} titleClass={TITLE_CLASS} intro="El enlace está incompleto. Cópialo entero y ábrelo otra vez.">
        <p className="mt-6">
          <a href="/" className={TEXT_LINK}>
            Ir al inicio
          </a>
        </p>
      </AuthScreen>
    );
  }

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    const name = username.trim();
    const problem = registering && !name ? 'Escribe un nombre de usuario.' : newPasswordProblem(password, repeat);
    setError(problem);
    if (problem) return;

    setSubmitting(true);
    try {
      if (registering) await redeemInvitation(code, name, password);
      else await redeemRecovery(code, password);
      queryClient.clear();
      window.location.replace('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar. Prueba otra vez.');
      setSubmitting(false);
    }
  };

  return (
    <AuthScreen
      title={title}
      titleClass={TITLE_CLASS}
      intro={registering ? 'Con ella tendrás tu propia biblioteca y tu progreso.' : 'Elige la contraseña nueva de tu cuenta.'}
    >
      {hasSession && (
        <p className="mt-3 text-sm text-obi">
          En este dispositivo hay una sesión abierta: se cerrará al terminar.
        </p>
      )}
      <form onSubmit={(event) => void onSubmit(event)} className="mt-8 space-y-4">
        {registering && (
          <AuthField
            label="Usuario"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            maxLength={64}
            value={username}
            onChange={setUsername}
          />
        )}
        <AuthField
          label={registering ? 'Contraseña' : 'Nueva contraseña'}
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          value={password}
          onChange={setPassword}
        />
        <AuthField
          label="Repetir contraseña"
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          value={repeat}
          onChange={setRepeat}
        />

        {error && <ErrorText>{error}</ErrorText>}

        <button type="submit" disabled={submitting} className={buttonClass('primary', 'lg', 'w-full')}>
          {submitting ? 'Guardando…' : registering ? 'Crear cuenta' : 'Guardar contraseña'}
        </button>
      </form>
    </AuthScreen>
  );
}

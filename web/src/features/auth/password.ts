export const MIN_PASSWORD_LENGTH = 8;

/** Why a new password is not accepted, or null. The server does not check its length. */
export function newPasswordProblem(password: string, repeat: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `La nueva contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  }
  if (password !== repeat) return 'Las contraseñas nuevas no coinciden.';
  return null;
}

/** Suwayomi trims the built-in administrator's password: it would not be the one typed. */
export function adminPasswordProblem(password: string): string | null {
  return password === password.trim() ? null : 'La contraseña no puede empezar ni acabar con un espacio.';
}

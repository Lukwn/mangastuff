export type CodePurpose = 'REGISTRATION' | 'RECOVERY';

const PATHS: Record<CodePurpose, string> = {
  REGISTRATION: '/invitacion',
  RECOVERY: '/recuperar',
};

/** The code goes in the fragment, so that it never reaches the server or its logs. */
export function codeLink(origin: string, purpose: CodePurpose, code: string): string {
  return `${origin}${PATHS[purpose]}#${encodeURIComponent(code)}`;
}

export function redeemPurpose(pathname: string): CodePurpose | null {
  const path = pathname.replace(/\/+$/, '');
  if (path === PATHS.REGISTRATION) return 'REGISTRATION';
  return path === PATHS.RECOVERY ? 'RECOVERY' : null;
}

export function codeFromHash(hash: string): string {
  const raw = hash.replace(/^#/, '');
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw.trim();
  }
}

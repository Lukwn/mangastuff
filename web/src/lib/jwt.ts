/** Decodes a JWT payload (not verified: the server does that), or null if malformed. */
export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    // atob yields one char per byte: names in the payload are UTF-8.
    const bytes = Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
    const payload: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The account a token belongs to (`sub`), or null when it cannot be told. */
export function tokenUserId(token: string | null): number | null {
  const sub = token ? decodeJwtPayload(token)?.sub : undefined;
  const id = typeof sub === 'string' && sub !== '' ? Number(sub) : NaN;
  return Number.isInteger(id) ? id : null;
}

import { describe, expect, it } from 'vitest';
import { decodeJwtPayload, tokenUserId } from './jwt';
import { canWithToken, tokenClaims } from './permissions';

function token(payload: object): string {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const base64 = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `header.${base64}.signature`;
}

describe('permissions', () => {
  it('allows everything without a token or without roles', () => {
    expect(canWithToken(null, 'DOWNLOAD_CHAPTERS')).toBe(true);
    expect(canWithToken(token({ sub: '1' }), 'MANAGE_USERS')).toBe(true);
    expect(canWithToken('broken', 'MANAGE_USERS')).toBe(true);
    expect(tokenClaims(token({ sub: '1' }))).toBeNull();
  });

  it('lets an administrator skip the permission list', () => {
    expect(canWithToken(token({ roles: ['ADMIN'], permissions: [] }), 'MANAGE_USERS')).toBe(true);
  });

  it('checks the list for everyone else', () => {
    const user = token({ roles: ['USER'], permissions: ['DOWNLOAD_CHAPTERS'] });
    expect(canWithToken(user, 'DOWNLOAD_CHAPTERS')).toBe(true);
    expect(canWithToken(user, 'INSTALL_EXTENSIONS')).toBe(false);
  });

  it('reads the user id and UTF-8 claims', () => {
    expect(tokenUserId(token({ sub: '2' }))).toBe(2);
    expect(tokenUserId(token({}))).toBeNull();
    expect(tokenUserId(null)).toBeNull();
    expect(decodeJwtPayload(token({ name: 'María ñ' }))).toEqual({ name: 'María ñ' });
  });
});

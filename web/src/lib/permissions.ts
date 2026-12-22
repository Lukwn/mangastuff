import type { UserPermission } from '../graphql/generated/graphql';
import { useAuthStore } from './auth';
import { decodeJwtPayload, tokenUserId } from './jwt';

export interface TokenClaims {
  roles: readonly string[];
  permissions: readonly string[];
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

/** Null without a token (AUTH_MODE=none) or without roles (a server with a single user). */
export function tokenClaims(token: string | null): TokenClaims | null {
  const payload = token ? decodeJwtPayload(token) : null;
  if (!payload || !Array.isArray(payload.roles)) return null;
  return { roles: strings(payload.roles), permissions: strings(payload.permissions) };
}

/** Whether to offer something: the server enforces it either way. */
export function canWithToken(token: string | null, permission: UserPermission): boolean {
  const claims = tokenClaims(token);
  return claims === null || claims.roles.includes('ADMIN') || claims.permissions.includes(permission);
}

export function useCan(permission: UserPermission): boolean {
  return useAuthStore((state) => canWithToken(state.accessToken, permission));
}

export function useUserId(): number | null {
  return useAuthStore((state) => tokenUserId(state.accessToken));
}

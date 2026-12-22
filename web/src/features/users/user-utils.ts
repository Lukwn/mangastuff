import type { UserPermission } from '../../graphql/generated/graphql';

/** The switches offered for an account; each stands for one or more permissions. */
export interface PermissionToggles {
  downloads: boolean;
  extensions: boolean;
}

export const NO_TOGGLES: PermissionToggles = { downloads: false, extensions: false };

const GROUPS: Record<keyof PermissionToggles, readonly UserPermission[]> = {
  downloads: ['DOWNLOAD_CHAPTERS'],
  extensions: ['INSTALL_EXTENSIONS', 'UNINSTALL_EXTENSIONS', 'MANAGE_EXTENSION_STORES'],
};

export function togglesFrom(permissions: readonly UserPermission[]): PermissionToggles {
  const has = (group: keyof PermissionToggles) => GROUPS[group].some((permission) => permissions.includes(permission));
  return { downloads: has('downloads'), extensions: has('extensions') };
}

/**
 * The whole list to send, as the server replaces it. A switch left as it was keeps what the
 * account had, and permissions without a switch are never touched.
 */
export function permissionsFrom(
  toggles: PermissionToggles,
  current: readonly UserPermission[] = [],
): UserPermission[] {
  const before = togglesFrom(current);
  let result = [...current];
  for (const group of ['downloads', 'extensions'] as const) {
    if (toggles[group] === before[group]) continue;
    result = result.filter((permission) => !GROUPS[group].includes(permission));
    if (toggles[group]) result.push(...GROUPS[group]);
  }
  return result;
}

const SUMMARY: readonly (readonly [UserPermission, string])[] = [
  ['DOWNLOAD_CHAPTERS', 'Puede descargar en el servidor'],
  ['INSTALL_EXTENSIONS', 'Puede instalar extensiones'],
  ['MANAGE_SETTINGS', 'Puede cambiar los ajustes del servidor'],
  ['MANAGE_USERS', 'Puede gestionar usuarios'],
];

export function permissionSummary(roles: readonly string[], permissions: readonly UserPermission[]): string {
  if (roles.includes('ADMIN')) return 'Administrador';
  const can = SUMMARY.filter(([permission]) => permissions.includes(permission)).map(([, label]) => label);
  return can.length > 0 ? can.join(' · ') : 'Solo leer';
}

/** `expiresAt` comes in Unix seconds. */
export function formatExpiry(expiresAt: string): string {
  return new Date(Number(expiresAt) * 1000).toLocaleString('es', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
}

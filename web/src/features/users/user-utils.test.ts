import { describe, expect, it } from 'vitest';
import { NO_TOGGLES, permissionSummary, permissionsFrom, togglesFrom } from './user-utils';

describe('permission switches', () => {
  it('grant nothing when all are off', () => {
    expect(permissionsFrom(NO_TOGGLES)).toEqual([]);
  });

  it('grant their whole group', () => {
    expect(permissionsFrom({ downloads: true, extensions: true })).toEqual([
      'DOWNLOAD_CHAPTERS',
      'INSTALL_EXTENSIONS',
      'UNINSTALL_EXTENSIONS',
      'MANAGE_EXTENSION_STORES',
    ]);
    expect(togglesFrom(['INSTALL_EXTENSIONS'])).toEqual({ downloads: false, extensions: true });
  });

  it('keep the permissions they do not show', () => {
    const current = ['ACCESS_NSFW', 'DOWNLOAD_CHAPTERS', 'INSTALL_EXTENSIONS'] as const;
    expect(permissionsFrom({ downloads: false, extensions: true }, current)).toEqual([
      'ACCESS_NSFW',
      'INSTALL_EXTENSIONS',
    ]);
    expect(permissionsFrom({ downloads: true, extensions: false }, current)).toEqual([
      'ACCESS_NSFW',
      'DOWNLOAD_CHAPTERS',
    ]);
  });

  it('are summed up in words', () => {
    expect(permissionSummary(['ADMIN'], [])).toBe('Administrador');
    expect(permissionSummary(['USER'], ['ACCESS_NSFW'])).toBe('Solo leer');
    expect(permissionSummary(['USER'], ['DOWNLOAD_CHAPTERS', 'INSTALL_EXTENSIONS'])).toBe(
      'Puede descargar en el servidor · Puede instalar extensiones',
    );
  });
});

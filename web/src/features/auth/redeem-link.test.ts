import { describe, expect, it } from 'vitest';
import { adminPasswordProblem, newPasswordProblem } from './password';
import { codeFromHash, codeLink, redeemPurpose } from './redeem-link';

describe('redeem links', () => {
  it('carry the code in the fragment', () => {
    const link = codeLink('https://lector.example', 'REGISTRATION', 'ABC123');
    expect(link).toBe('https://lector.example/invitacion#ABC123');
    expect(codeLink('https://lector.example', 'RECOVERY', 'ABC123')).toBe('https://lector.example/recuperar#ABC123');
    expect(codeFromHash(new URL(link).hash)).toBe('ABC123');
  });

  it('are recognized by their path', () => {
    expect(redeemPurpose('/invitacion')).toBe('REGISTRATION');
    expect(redeemPurpose('/recuperar/')).toBe('RECOVERY');
    expect(redeemPurpose('/library')).toBeNull();
  });

  it('trim the code', () => {
    expect(codeFromHash('#%20ABC%20')).toBe('ABC');
    expect(codeFromHash('')).toBe('');
  });
});

describe('new passwords', () => {
  it('need eight characters, twice the same', () => {
    expect(newPasswordProblem('1234567', '1234567')).toMatch('al menos 8');
    expect(newPasswordProblem('12345678', '12345679')).toMatch('no coinciden');
    expect(newPasswordProblem('12345678', '12345678')).toBeNull();
  });

  it('of the administrator cannot start or end with a space', () => {
    expect(adminPasswordProblem(' 12345678')).not.toBeNull();
    expect(adminPasswordProblem('12345678 ')).not.toBeNull();
    expect(adminPasswordProblem('1234 5678')).toBeNull();
  });
});

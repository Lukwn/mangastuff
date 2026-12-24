import { afterEach, describe, expect, it, vi } from 'vitest';
import { loginWithCredentials, redeemInvitation, useAuthStore } from './auth';

const token = (sub: string) => `h.${btoa(JSON.stringify({ sub }))}.s`;
const respond = (body: object) => vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(body));

afterEach(() => {
  vi.restoreAllMocks();
  useAuthStore.setState({ accessToken: null, refreshToken: null, userId: null });
  localStorage.clear();
});

describe('signing in', () => {
  const signIn = async (sub: string) => {
    respond({ data: { login: { accessToken: token(sub), refreshToken: 'r' } } });
    await loginWithCredentials('name', 'password');
  };

  it('forgets personal data only when another account comes in', async () => {
    localStorage.setItem('lector.recommendations', 'mine');
    localStorage.setItem('lector.sharp-covers', '[[1,"/a.jpg"]]');
    localStorage.setItem('lector.front-banner', '{"mangaId":1,"banner":null}');
    await signIn('1');
    useAuthStore.getState().clearAuth();
    await signIn('1');
    expect(localStorage.getItem('lector.recommendations')).toBe('mine');

    useAuthStore.getState().clearAuth();
    await signIn('2');
    expect(localStorage.getItem('lector.recommendations')).toBeNull();
    expect(localStorage.getItem('lector.sharp-covers')).toBeNull();
    expect(localStorage.getItem('lector.front-banner')).toBeNull();
    expect(useAuthStore.getState().userId).toBe(2);
  });

  it('explains why a code is rejected', async () => {
    respond({ errors: [{ message: 'Exception while fetching data (/x) : Invalid or expired code\n\tat y' }] });
    await expect(redeemInvitation('c', 'u', 'p')).rejects.toThrow('Este enlace ya no sirve. Pide otro.');
  });
});

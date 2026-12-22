import { beforeEach, describe, expect, it } from 'vitest';
import { useAccentStore } from './accent';

const property = () => document.documentElement.style.getPropertyValue('--color-obi');
const hrefs = () => [...document.head.querySelectorAll('link')].map((link) => link.getAttribute('href'));
const ORIGINAL = ['/favicon.ico', '/icon.svg', '/manifest.webmanifest'];

beforeEach(() => {
  document.head.innerHTML = `
    <link rel="icon" href="/favicon.ico">
    <link rel="icon" href="/icon.svg">
    <link rel="manifest" href="/manifest.webmanifest">`;
  useAccentStore.getState().setAccent('yellow');
});

describe('accent store', () => {
  it('paints the page and swaps the links', () => {
    useAccentStore.getState().setAccent('red');
    useAccentStore.getState().setAccent('blue');

    expect(property()).toBe('#5ab4ff');
    expect(hrefs()).toEqual(['/icon-blue.svg', '/icon-blue.svg', '/manifest-blue.webmanifest']);
  });

  it('restores everything with the default', () => {
    useAccentStore.getState().setAccent('red');
    useAccentStore.getState().setAccent('yellow');

    expect(property()).toBe('');
    expect(hrefs()).toEqual(ORIGINAL);
  });

  it('works without links', () => {
    document.head.innerHTML = '';
    useAccentStore.getState().setAccent('green');

    expect(property()).toBe('#93e24b');
  });

  it('falls back to the default on an unknown stored accent', async () => {
    useAccentStore.getState().setAccent('red');
    localStorage.setItem('lector.accent', JSON.stringify({ state: { accent: 'mauve' }, version: 1 }));
    await useAccentStore.persist.rehydrate();

    expect(useAccentStore.getState().accent).toBe('yellow');
    expect(property()).toBe('');
    expect(hrefs()).toEqual(ORIGINAL);
  });
});

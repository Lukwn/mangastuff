import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canReload } from './app-update';

describe('canReload', () => {
  let visibility: DocumentVisibilityState;

  beforeEach(() => {
    visibility = 'hidden';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  it('reloads a hidden page with nothing to lose', () => {
    expect(canReload(document, '/')).toBe(true);
    expect(canReload(document, '/manga/3')).toBe(true);
  });

  it('never reloads in front of the user', () => {
    visibility = 'visible';
    expect(canReload(document, '/')).toBe(false);
  });

  it('leaves the reader alone', () => {
    expect(canReload(document, '/manga/3/chapter/14')).toBe(false);
  });

  it('waits for an open dialog', () => {
    document.body.innerHTML = '<dialog open></dialog>';
    expect(canReload(document, '/')).toBe(false);
  });

  it.each(['input', 'textarea', 'select'])('waits for a focused %s', (tag) => {
    const field = document.body.appendChild(document.createElement(tag));
    field.focus();
    expect(canReload(document, '/')).toBe(false);
  });
});

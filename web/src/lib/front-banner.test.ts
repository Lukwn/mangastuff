import { beforeEach, describe, expect, it } from 'vitest';
import { forgetFrontBanner, readFrontBanner, rememberFrontBanner } from './front-banner';

describe('front banner', () => {
  beforeEach(() => localStorage.clear());

  it('gives back what was remembered', () => {
    expect(readFrontBanner()).toBeNull();
    rememberFrontBanner(3, '/banner.jpg');
    expect(readFrontBanner()).toEqual({ mangaId: 3, banner: '/banner.jpg' });
    rememberFrontBanner(4, null);
    expect(readFrontBanner()).toEqual({ mangaId: 4, banner: null });
  });

  it('ignores broken or unexpected values', () => {
    for (const value of ['{', '7', 'null', '{"mangaId":"1","banner":null}', '{"mangaId":1}']) {
      localStorage.setItem('lector.front-banner', value);
      expect(readFrontBanner()).toBeNull();
    }
  });

  it('forgets', () => {
    rememberFrontBanner(3, '/banner.jpg');
    forgetFrontBanner();
    expect(readFrontBanner()).toBeNull();
  });
});

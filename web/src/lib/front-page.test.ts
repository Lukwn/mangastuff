import { beforeEach, describe, expect, it } from 'vitest';
import { forgetFrontPage, readFrontPage, rememberFrontPage } from './front-page';

const volumes = { chapterId: 9, current: '2', covers: [{ volume: '2', url: '/2.jpg' }] };

describe('front page', () => {
  beforeEach(() => localStorage.clear());

  it('gives back what was remembered', () => {
    expect(readFrontPage()).toBeNull();
    rememberFrontPage({ mangaId: 3, banner: '/banner.jpg', volumes: null });
    expect(readFrontPage()).toEqual({ mangaId: 3, banner: '/banner.jpg', volumes: null });
    rememberFrontPage({ mangaId: 4, banner: null, volumes });
    expect(readFrontPage()).toEqual({ mangaId: 4, banner: null, volumes });
  });

  it('reads what earlier versions wrote, not knowing about volumes', () => {
    localStorage.setItem('lector.front-banner', '{"mangaId":1,"banner":null}');
    expect(readFrontPage()).toStrictEqual({ mangaId: 1, banner: null });
  });

  it('takes malformed volumes as unknown', () => {
    for (const bad of ['7', '{}', '{"chapterId":1,"current":"1","covers":[{"volume":1}]}']) {
      localStorage.setItem('lector.front-banner', `{"mangaId":1,"banner":null,"volumes":${bad}}`);
      expect(readFrontPage()).toStrictEqual({ mangaId: 1, banner: null });
    }
  });

  it('ignores broken or unexpected values', () => {
    for (const value of ['{', '7', 'null', '{"mangaId":"1","banner":null}', '{"mangaId":1}']) {
      localStorage.setItem('lector.front-banner', value);
      expect(readFrontPage()).toBeNull();
    }
  });

  it('forgets', () => {
    rememberFrontPage({ mangaId: 3, banner: '/banner.jpg' });
    forgetFrontPage();
    expect(readFrontPage()).toBeNull();
  });
});

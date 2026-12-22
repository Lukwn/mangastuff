import { describe, expect, it } from 'vitest';
import { callbackTrackerId, oauthUrl, withKnownFirst } from './tracking-utils';

describe('oauth', () => {
  const tracker = { id: 2, name: 'AniList', authUrl: 'https://anilist.co/authorize?client_id=1&response_type=token' };

  it('asks the site to come back to this server, with the tracker in the state', () => {
    const url = new URL(oauthUrl(tracker, 'https://example.org'));
    expect(url.searchParams.get('client_id')).toBe('1');
    expect(JSON.parse(url.searchParams.get('state') ?? '')).toEqual({
      redirectUrl: 'https://example.org/tracker/login/oauth',
      trackerId: 2,
      trackerName: 'AniList',
    });
  });

  it('reads the tracker from the query or from the hash', () => {
    const state = encodeURIComponent(JSON.stringify({ trackerId: 2 }));
    expect(callbackTrackerId(new URL(`https://example.org/cb?code=x&state=${state}`))).toBe(2);
    expect(callbackTrackerId(new URL(`https://example.org/cb#access_token=x&state=${state}`))).toBe(2);
    expect(callbackTrackerId(new URL('https://example.org/cb?state=%7Bbroken'))).toBeNull();
    expect(callbackTrackerId(new URL('https://example.org/cb'))).toBeNull();
  });
});

describe('withKnownFirst', () => {
  it('moves the known entry to the top without losing any', () => {
    const results = [{ remoteId: '1' }, { remoteId: '2' }, { remoteId: '3' }];
    expect(withKnownFirst(results, 3).map((item) => item.remoteId)).toEqual(['3', '1', '2']);
    expect(withKnownFirst(results, 9)).toEqual(results);
    expect(withKnownFirst(results, null)).toEqual(results);
  });
});

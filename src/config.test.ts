import { describe, expect, it } from 'vitest';

import { requireHttpsUrl, webUrl } from './config';

describe('requireHttpsUrl', () => {
  it('trims and drops trailing slashes', () => {
    expect(requireHttpsUrl('X', ' https://api.example.in/api/v1/ ')).toBe(
      'https://api.example.in/api/v1',
    );
  });

  it.each(['', '   ', 'http://api.example.in', 'api.example.in', 'ftp://x'])(
    'refuses %j',
    (value) => {
      expect(() => requireHttpsUrl('X', value)).toThrow(/X/);
    },
  );
});

describe('webUrl', () => {
  it('uses the variable when set', () => {
    expect(webUrl('https://stockkart.co.in/', 'https://api.stockkart.co.in/api/v1')).toBe(
      'https://stockkart.co.in',
    );
  });

  it('drops a leading api. from the API origin when unset', () => {
    expect(webUrl(undefined, 'https://api.stockkart.co.in/api/v1')).toBe('https://stockkart.co.in');
  });

  it('keeps an origin without api. as it is (port included)', () => {
    expect(webUrl('', 'https://10.0.2.2:8443/api/v1')).toBe('https://10.0.2.2:8443');
  });

  it('refuses a plain-HTTP web URL', () => {
    expect(() => webUrl('http://stockkart.co.in', 'https://api.stockkart.co.in')).toThrow(
      /EXPO_PUBLIC_WEB_URL/,
    );
  });
});

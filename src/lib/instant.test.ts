import { describe, expect, it } from 'vitest';

import { instantLabel, isPast, istDay } from './instant';

describe('instant', () => {
  it('a server instant is the day it falls on in India', () => {
    expect(istDay('2026-12-31T18:30:00Z')).toBe('2027-01-01');
    expect(istDay('2026-12-31T10:00:00Z')).toBe('2026-12-31');
    expect(istDay(null)).toBeNull();
    expect(istDay('not a date')).toBeNull();
  });

  it('reads as "3 Dec 2026"', () => {
    expect(instantLabel('2026-12-03T05:00:00Z')).toBe('3\u00a0Dec\u00a02026');
    expect(instantLabel(undefined)).toBe('');
  });

  it('past or not', () => {
    const now = Date.parse('2026-12-31T00:00:00Z');
    expect(isPast('2026-12-30T00:00:00Z', now)).toBe(true);
    expect(isPast('2027-01-30T00:00:00Z', now)).toBe(false);
    expect(isPast(null, now)).toBe(false);
  });
});

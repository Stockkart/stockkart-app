import { describe, expect, it } from 'vitest';

import {
  daysIn,
  defaultGranularity,
  granularityChoices,
  periodLong,
  periodShort,
} from './chartText';

describe('period labels', () => {
  it('reads each server bucket key', () => {
    expect(periodShort('2026-10-01T05:00')).toBe('5:00\u00a0am');
    expect(periodLong('2026-10-01T17:00')).toBe('1\u00a0Oct, 5:00\u00a0pm');
    expect(periodShort('2026-10-01')).toBe('1\u00a0Oct');
    expect(periodLong('2026-10-01')).toBe('1\u00a0Oct\u00a02026');
    expect(periodShort('2026-09-28_week')).toBe('28\u00a0Sep');
    expect(periodLong('2026-09-28_week')).toBe('Week from 28\u00a0Sep\u00a02026');
    expect(periodShort('2026-10')).toBe('Oct');
    expect(periodLong('2026-10')).toBe('Oct\u00a02026');
  });

  it('shows an unknown key as sent', () => {
    expect(periodShort('Q3')).toBe('Q3');
    expect(periodLong('2026-13')).toBe('2026-13');
  });
});

describe('granularity', () => {
  it('counts both end days', () => {
    expect(daysIn({ from: '2026-12-01', to: '2026-12-31' })).toBe(31);
    expect(daysIn({ from: '2026-12-31', to: '2026-12-31' })).toBe(1);
  });

  it('starts with the bucket that fits the period', () => {
    expect(defaultGranularity({ from: '2026-12-31', to: '2026-12-31' })).toBe('hour');
    expect(defaultGranularity({ from: '2026-12-01', to: '2026-12-31' })).toBe('day');
    expect(defaultGranularity({ from: '2026-09-01', to: '2026-12-31' })).toBe('week');
    expect(defaultGranularity({ from: '2026-01-01', to: '2026-12-31' })).toBe('month');
  });

  it('offers By hour only for a day or two', () => {
    expect(
      granularityChoices({ from: '2026-12-31', to: '2026-12-31' }).map((c) => c.value),
    ).toEqual(['hour', 'day', 'week', 'month']);
    expect(
      granularityChoices({ from: '2026-12-01', to: '2026-12-31' }).map((c) => c.value),
    ).toEqual(['day', 'week', 'month']);
    expect(
      granularityChoices({ from: '2026-12-31', to: '2026-12-31' }, false).map((c) => c.value),
    ).toEqual(['day', 'week', 'month']);
  });
});

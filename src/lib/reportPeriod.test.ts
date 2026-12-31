import { describe, expect, it } from 'vitest';

import {
  accountingQueryDays,
  analyticsRange,
  gstMonth,
  makePeriod,
  periodRange,
  previousMonth,
} from './reportPeriod';

describe('reportPeriod', () => {
  // 31 Dec 2026 is a Thursday.
  const today = '2026-12-31';

  it('chips cover India days up to today', () => {
    expect(periodRange('today', today)).toEqual({ from: today, to: today });
    expect(periodRange('week', today)).toEqual({ from: '2026-12-28', to: today });
    expect(periodRange('week', '2026-12-28')).toEqual({ from: '2026-12-28', to: '2026-12-28' });
    expect(periodRange('week', '2027-01-03')).toEqual({ from: '2026-12-28', to: '2027-01-03' });
    expect(periodRange('month', today)).toEqual({ from: '2026-12-01', to: today });
    expect(periodRange('lastMonth', today)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(periodRange('lastMonth', '2027-01-15')).toEqual({ from: '2026-12-01', to: today });
    expect(periodRange('lastMonth', '2028-03-02')).toEqual({
      from: '2028-02-01',
      to: '2028-02-29',
    });
  });

  it('custom keeps the picked days in order', () => {
    expect(periodRange('custom', today, { from: '2026-12-05', to: '2026-12-10' })).toEqual({
      from: '2026-12-05',
      to: '2026-12-10',
    });
    expect(makePeriod('custom', today, { from: '2026-12-10', to: '2026-12-05' })).toEqual({
      choice: 'custom',
      from: '2026-12-05',
      to: '2026-12-10',
    });
  });

  it('analytics gets IST day edges as UTC instants, the end inclusive', () => {
    expect(analyticsRange({ from: '2026-12-01', to: '2026-12-31' })).toEqual({
      startDate: '2026-11-30T18:30:00.000Z',
      endDate: '2026-12-31T18:29:59.999Z',
    });
  });

  it('accounting filters are widened a day each side (the server leaves both ends out)', () => {
    expect(accountingQueryDays({ from: '2026-12-01', to: '2026-12-31' })).toEqual({
      from: '2026-11-30',
      to: '2027-01-01',
    });
  });

  it('GST months are zero-padded', () => {
    expect(gstMonth('2027-01-05')).toBe('2027-01');
    expect(previousMonth('2027-01')).toBe('2026-12');
    expect(previousMonth('2026-03')).toBe('2026-02');
  });
});

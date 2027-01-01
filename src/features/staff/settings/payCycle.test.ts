import { describe, expect, it } from 'vitest';

import {
  cycleLines,
  cycleRange,
  cycleRangeText,
  cycleState,
  cycleTimeline,
  salaryPeriodOf,
} from './payCycle';

const NB = '\u00a0';

describe('the salary month calendar', () => {
  it('is the calendar month for start day 1', () => {
    expect(cycleRange('2027-02', 1)).toEqual({ from: '2027-02-01', to: '2027-02-28' });
    expect(cycleRange('2028-02', null)).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(salaryPeriodOf(1, '2026-12-31')).toBe('2026-12');
  });

  it('runs from day d of the month before to day d − 1, named after the month it ends in', () => {
    expect(cycleRange('2027-01', 26)).toEqual({ from: '2026-12-26', to: '2027-01-25' });
    expect(salaryPeriodOf(26, '2026-12-25')).toBe('2026-12');
    expect(salaryPeriodOf(26, '2026-12-26')).toBe('2027-01');
    expect(salaryPeriodOf(40, '2026-12-26')).toBe('2026-12');
  });

  it('gives the reminder, the close and the review date', () => {
    const timeline = cycleTimeline('2027-01', 26, 2, 3);
    expect(timeline).toEqual({
      from: '2026-12-26',
      closesOn: '2027-01-25',
      remindOn: '2027-01-23',
      reviewBy: '2027-01-28',
    });
    expect(cycleRangeText(timeline)).toBe(`This month's salary: 26${NB}Dec to 25${NB}Jan`);
    expect(cycleLines(timeline)).toEqual([
      `Reminder on 23${NB}Jan`,
      `Attendance closes at the end of 25${NB}Jan`,
      `Submit payroll by 28${NB}Jan`,
    ]);
    expect(cycleLines(cycleTimeline('2027-01', 1, 0, 3))[0]).toBe('No reminder');
  });

  it('says where the month stands', () => {
    const timeline = cycleTimeline('2027-01', 26, 2, 3);
    expect(cycleState(timeline, '2027-01-25')).toBe('OPEN');
    expect(cycleState(timeline, '2027-01-28')).toBe('IN_REVIEW');
    expect(cycleState(timeline, '2027-01-29')).toBe('REVIEW_OVERDUE');
  });
});

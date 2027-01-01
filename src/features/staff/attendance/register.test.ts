import { describe, expect, it } from 'vitest';

import type { MonthCell } from '../../../api/staffAttendanceCalls';
import { monthRow, NO_TOTALS } from '../../../../test-support/staff-attendance-fakes';
import {
  bulkNeedsReason,
  calendarWeeks,
  canOpenCell,
  cellMark,
  cellSource,
  cellSpoken,
  hoursText,
  isBlankFuture,
  markUnmarkedBody,
  monthStats,
  monthText,
  recentMonths,
  rederiveText,
  registerCounts,
  registerFileName,
  rowMatches,
  startMonth,
  statusMark,
  totalsLines,
  unmarkedDates,
  weekdayDayText,
} from './register';

const DATES = ['2026-12-01', '2026-12-02', '2026-12-03'];
const P: MonthCell = { status: 'PRESENT', markSource: 'BIOMETRIC_APP', workedMinutes: 495 };
const HAND: MonthCell = { status: 'PRESENT' };
const U: MonthCell = { status: 'UNMARKED' };
const FUTURE: MonthCell = { status: 'UNMARKED', future: true };

describe('months', () => {
  it('names a month and lists the last twelve, newest first', () => {
    expect(monthText('2026-12')).toBe('Dec\u00a02026');
    expect(monthText('nope')).toBe('');
    const months = recentMonths('2027-01');
    expect(months).toHaveLength(12);
    expect(months.slice(0, 3)).toEqual(['2027-01', '2026-12', '2026-11']);
  });

  it('never starts after the current month', () => {
    expect(startMonth('2026-11', '2027-01')).toBe('2026-11');
    expect(startMonth('2027-02', '2027-01')).toBe('2027-01');
    expect(startMonth(undefined, '2027-01')).toBe('2027-01');
    expect(startMonth('2026-13', '2027-01')).toBe('2027-01');
  });

  it('says a day with its weekday', () => {
    expect(weekdayDayText('2026-12-03')).toBe('Thu\u00a03\u00a0Dec');
  });
});

describe('register rows', () => {
  it('writes the server totals in two lines, leaving zero counts out', () => {
    const lines = totalsLines({
      ...NO_TOTALS,
      present: 21.5,
      halfDays: 1,
      absent: 2,
      unmarked: 3,
      lateDays: 4,
      workedMinutes: 10580,
    });
    expect(lines.days).toBe('Present 21.5\u00a0· Half days 1\u00a0· Absent 2');
    expect(lines.rest).toBe('Not marked 3\u00a0· Late 4\u00a0· 176 h 20 m');
    expect(totalsLines(NO_TOTALS)).toEqual({ days: 'Present 0', rest: '' });
    expect(hoursText(null)).toBe('0 h');
  });

  it('filters by the server totals and by where a day came from', () => {
    const late = monthRow([P], { lateFromBreakDays: 1 });
    const unmarked = monthRow([U], { unmarked: 1 }, { employeeId: 'e2' });
    const hand = monthRow([HAND, FUTURE], { present: 1 }, { employeeId: 'e3' });
    expect(rowMatches(late, 'LATE')).toBe(true);
    expect(rowMatches(late, 'APP')).toBe(true);
    expect(rowMatches(late, 'HAND')).toBe(false);
    expect(rowMatches(unmarked, 'UNMARKED')).toBe(true);
    expect(rowMatches(hand, 'HAND')).toBe(true);
    expect(registerCounts([late, unmarked, hand])).toEqual({
      ALL: 3,
      UNMARKED: 1,
      LATE: 1,
      ABSENT: 0,
      LEAVE: 0,
      HAND: 1,
      APP: 1,
    });
  });

  it('reads a cell source the way the month register sends it', () => {
    expect(cellSource({ status: 'PRESENT' })).toBe('HAND');
    expect(cellSource({ status: 'PRESENT', markSource: 'BULK_PRESENT' })).toBe('HAND');
    expect(cellSource({ status: 'PRESENT', markSource: 'REQUEST' })).toBe('APP');
    expect(cellSource({ status: 'WEEK_OFF' })).toBeNull();
  });
});

describe('calendar', () => {
  it('gives every status a letter and a word, never colour alone', () => {
    expect(cellMark(P)).toMatchObject({ tone: 'present', letter: 'P', word: 'Present' });
    expect(cellMark({ status: 'ABSENT' }).letter).toBe('A');
    expect(cellMark({ status: 'HALF_DAY', late: true })).toMatchObject({ letter: '½', late: true });
    expect(cellMark({ status: 'LEAVE', halfDayLeave: true, otherHalf: 'PRESENT' })).toMatchObject({
      letter: 'L½',
      word: 'Half-day leave',
    });
    expect(cellMark({ status: 'PRESENT', lateFromBreak: true }).late).toBe(true);
    expect(statusMark('UNMARKED')).toMatchObject({ tone: 'unmarked', letter: '?' });
    expect(statusMark('HOLIDAY').letter).toBe('H');
    expect(statusMark('WEEK_OFF').letter).toBe('W');
  });

  it('a future day nobody marked is blank and does not open; a future holiday does', () => {
    expect(isBlankFuture(FUTURE)).toBe(true);
    expect(cellMark(FUTURE)).toMatchObject({ tone: 'blank', letter: '' });
    expect(canOpenCell(FUTURE)).toBe(false);
    expect(canOpenCell({ status: 'HOLIDAY', future: true })).toBe(true);
    expect(canOpenCell({ status: 'NOT_EMPLOYED' })).toBe(false);
  });

  it('speaks a day in full', () => {
    expect(
      cellSpoken('2026-12-03', { ...P, late: true, missingCheckOut: true, awayFromShop: true }),
    ).toBe('Thu\u00a03\u00a0Dec. Present, Late, Away from the shop, No check-out, 8 h 15 m');
  });

  it('lays the month out in weeks from Monday with the cell of each date', () => {
    const weeks = calendarWeeks('2026-12', DATES, [P, U, FUTURE]);
    // 1 Dec 2026 is a Tuesday.
    expect(weeks[0][0]).toBeNull();
    expect(weeks[0][1]).toEqual({ date: '2026-12-01', day: 1, cell: P });
    expect(weeks[0][4]).toEqual({ date: '2026-12-04', day: 4, cell: null });
    expect(weeks.every((week) => week.length === 7)).toBe(true);
  });

  it('lists the month summary tiles from the server totals', () => {
    const stats = monthStats({ ...NO_TOTALS, present: 20, workedMinutes: 600 });
    expect(stats.map((s) => s.key)).toEqual([
      'present',
      'halfDays',
      'leave',
      'absent',
      'unmarked',
      'late',
      'weekOff',
      'holiday',
      'hours',
    ]);
    expect(stats.find((s) => s.key === 'hours')?.value).toBe('10 h');
    const more = monthStats({ ...NO_TOTALS, lateFromBreakDays: 2, overtimeMinutes: 90 });
    expect(more.find((s) => s.key === 'lateFromBreak')?.value).toBe('2');
    expect(more.find((s) => s.key === 'overtime')?.value).toBe('1 h 30 m');
  });
});

describe('mark the days not marked', () => {
  const a = monthRow([P, U, FUTURE]);
  const b = monthRow([U, P, FUTURE], {}, { employeeId: 'e2', markReasonRequired: true });
  const done = monthRow([P, P, FUTURE], {}, { employeeId: 'e3' });

  it('sends only past days not marked and only the people who have one', () => {
    expect(unmarkedDates(DATES, [a, b, done])).toEqual(['2026-12-01', '2026-12-02']);
    expect(markUnmarkedBody(DATES, [a, b, done])).toEqual({
      dates: ['2026-12-01', '2026-12-02'],
      employeeIds: ['e1', 'e2'],
    });
    expect(markUnmarkedBody(DATES, [done])).toBeNull();
  });

  it('needs a reason when someone it marks uses the Attendance app', () => {
    expect(bulkNeedsReason(DATES, [a])).toBe(false);
    expect(bulkNeedsReason(DATES, [a, b])).toBe(true);
    expect(bulkNeedsReason(DATES, [{ ...done, markReasonRequired: true }])).toBe(false);
  });
});

describe('files and results', () => {
  it('names the export like the server does', () => {
    expect(registerFileName('2026-12')).toBe('attendance-2026-12.xlsx');
  });

  it('says what working the days out again did', () => {
    const base = { period: '2026-12', from: '2026-12-01', to: '2026-12-31', unchanged: 0 };
    expect(rederiveText({ ...base, updated: 0, handMarked: 0, skipped: 0 })).toBe(
      'Every day from app punches was already up to date.',
    );
    expect(rederiveText({ ...base, updated: 3, handMarked: 1, skipped: 2 })).toBe(
      '3 days worked out again. 1 day marked by hand was left as it is. 2 days changed meanwhile and were left.',
    );
  });
});

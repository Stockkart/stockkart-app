import { describe, expect, it } from 'vitest';

import type { LeaveType } from '../../../api/contracts';
import {
  leaveTypeBody,
  leaveTypeDraftOf,
  leaveTypeLine,
  leaveTypeProblems,
  NEW_LEAVE_TYPE,
  quotaOf,
} from './leaveTypeForm';

/** `expect`, with a text's no-break spaces made plain so a test reads like the screen. */
const see = (value: unknown) =>
  expect(typeof value === 'string' ? value.replace(/\u00a0/g, ' ') : value);
const casual: LeaveType = {
  id: 'lt1',
  name: 'Casual',
  paid: true,
  yearlyQuotaDays: 12,
  joinRule: 'QUARTERLY',
  maxConsecutiveDays: 3,
  active: true,
  systemDefault: 'CASUAL',
};

describe('a leave type', () => {
  it('reads days a year: blank is no limit, half days allowed', () => {
    see(quotaOf('')).toBeNull();
    see(quotaOf('1.5')).toBe(1.5);
    see(quotaOf('366')).toBe(366);
    see(quotaOf('367')).toBeUndefined();
    see(quotaOf('1.25')).toBeUndefined();
  });

  it('sends every stored value back, so nothing is cleared by an edit of one field', () => {
    const draft = { ...leaveTypeDraftOf(casual), name: ' Casual leave ' };
    see(leaveTypeProblems(draft)).toEqual({});
    see(leaveTypeBody(draft)).toEqual({
      name: 'Casual leave',
      paid: true,
      yearlyQuotaDays: 12,
      joinRule: 'QUARTERLY',
      maxConsecutiveDays: 3,
      active: true,
    });
  });

  it('reads a type saved before the join rules existed as "by day"', () => {
    see(leaveTypeDraftOf({ ...casual, joinRule: null }).joinRule).toBe('DAILY');
  });

  it('a new type starts paid, by month, with no limits', () => {
    see(leaveTypeBody({ ...NEW_LEAVE_TYPE, name: 'Festival' })).toEqual({
      name: 'Festival',
      paid: true,
      yearlyQuotaDays: null,
      joinRule: 'MONTHLY',
      maxConsecutiveDays: null,
      active: true,
    });
  });

  it('says what is wrong under each field', () => {
    see(leaveTypeProblems({ ...NEW_LEAVE_TYPE, name: ' ', quota: '400', maxInRow: '91' })).toEqual({
      name: 'Write the name of the leave type',
      quota: 'Write a number of days from 0 to 366',
      maxInRow: 'Write whole days from 1 to 90, or leave it empty',
    });
    see(leaveTypeProblems({ ...NEW_LEAVE_TYPE, name: 'x'.repeat(51) }).name).toBe(
      'At most 50 characters',
    );
  });

  it('describes a type in one line', () => {
    see(leaveTypeLine(casual)).toBe(`Paid · 12 days a year · up to 3 in a row`);
    see(
      leaveTypeLine({
        ...casual,
        paid: false,
        yearlyQuotaDays: null,
        maxConsecutiveDays: null,
        active: false,
      }),
    ).toBe(`Unpaid · No limit · Off`);
    see(leaveTypeLine({ ...casual, yearlyQuotaDays: 1, maxConsecutiveDays: null })).toBe(
      `Paid · 1 day a year`,
    );
  });
});

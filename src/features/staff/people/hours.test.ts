import { describe, expect, it } from 'vitest';

import {
  FULL,
  NO_PEOPLE_SETTINGS,
  PEOPLE_SETTINGS,
} from '../../../../test-support/staff-people-fakes';
import { STORED } from '../../../../test-support/staff';
import {
  hasOwnHours,
  hoursText,
  ownBreakSummary,
  ownHoursOf,
  ownHoursPatch,
  ownHoursProblems,
  shiftChangeBody,
  shiftHistory,
  shiftOptions,
  todayHoursLine,
} from './hours';

const NO_OWN = {
  workStart: null,
  workEnd: null,
  breakStart: null,
  breakMinutes: null,
  breakBufferMinutes: null,
};

describe('hours', () => {
  it('says the hours in words, with "next morning" for a night', () => {
    expect(hoursText('07:00', '15:00')).toBe('7:00\u00a0am to 3:00\u00a0pm');
    expect(hoursText('22:00', '06:00')).toBe('10:00\u00a0pm to 6:00\u00a0am next morning');
    expect(hoursText(null, '06:00')).toBe('');
  });

  it("today's line names where the hours come from, with the times it knows", () => {
    expect(todayHoursLine(STORED, PEOPLE_SETTINGS)).toBe(
      'Own hours\u00a0· 7:00\u00a0am to 3:00\u00a0pm',
    );
    const onShift = { ...STORED, ...NO_OWN, hoursSource: 'SHIFT' as const };
    expect(
      todayHoursLine({ ...onShift, shiftToday: { id: 's2', name: 'Night' } }, PEOPLE_SETTINGS),
    ).toBe('Night\u00a0· 10:00\u00a0pm to 6:00\u00a0am next morning');
    // a shift the settings read does not know: its name alone
    expect(todayHoursLine({ ...onShift, shiftToday: { id: 'x', name: 'Late' } }, null)).toBe(
      'Late',
    );
    expect(todayHoursLine({ ...STORED, hoursSource: 'SHOP' }, NO_PEOPLE_SETTINGS)).toBe(
      'Shop hours\u00a0· 9:00\u00a0am to 9:00\u00a0pm',
    );
  });

  it('offers the shifts, then the shop hours', () => {
    expect(shiftOptions(PEOPLE_SETTINGS).map((o) => [o.id, o.label])).toEqual([
      ['s1', 'Morning'],
      ['s2', 'Night'],
      ['', 'Shop hours'],
    ]);
    expect(shiftOptions(null)).toHaveLength(1);
  });

  it('a shift change sends null for the shop hours', () => {
    expect(shiftChangeBody(['e1'], '', '2026-12-31')).toEqual({
      employeeIds: ['e1'],
      shiftId: null,
      from: '2026-12-31',
    });
    expect(shiftChangeBody(['e1', 'e2'], 's1', '2026-12-31').shiftId).toBe('s1');
  });

  it('the history is newest first and names a deleted shift', () => {
    expect(shiftHistory(FULL.shiftChanges)).toEqual([
      'From 10\u00a0Jan\u00a02026: Shop hours',
      'From 1\u00a0Apr\u00a02025: Morning',
    ]);
    expect(
      shiftHistory([{ from: '2026-01-10', shiftId: 'gone', shiftName: null, at: null }]),
    ).toEqual(["From 10\u00a0Jan\u00a02026: A deleted shift (shop's hours)"]);
    expect(shiftHistory(null)).toEqual([]);
  });

  it('own hours or an own break count as own hours', () => {
    expect(hasOwnHours(STORED)).toBe(true);
    expect(hasOwnHours(NO_OWN)).toBe(false);
    expect(hasOwnHours({ ...NO_OWN, breakBufferMinutes: 0 })).toBe(true);
  });

  it('checks what the server checks', () => {
    const ok = ownHoursOf(STORED);
    expect(ownHoursProblems(ok)).toEqual({});
    expect(ownHoursProblems({ ...ok, workEnd: '' })).toEqual({
      workEnd: 'Own hours need both a start and an end',
    });
    expect(ownHoursProblems({ ...ok, workStart: '25:00' }).workStart).toBe(
      'Type a time like 09:30',
    );
    expect(ownHoursProblems({ ...ok, workEnd: '07:00' }).workEnd).toBe('Start and end must differ');
    // 20:00 to 13:00 next day is 17 hours
    expect(ownHoursProblems({ ...ok, workStart: '20:00', workEnd: '13:00' }).workEnd).toBe(
      'Own hours may be at most 16 hours long',
    );
    expect(ownHoursProblems({ ...ok, workStart: '22:00', workEnd: '06:00' })).toEqual({});
    expect(ownHoursProblems({ ...ok, breakMinutes: '4', breakBufferMinutes: '61' })).toEqual({
      breakMinutes: 'From 5 to 180 minutes',
      breakBufferMinutes: 'From 0 to 60 minutes',
    });
  });

  it('the patch clears what is left empty and touches nothing else', () => {
    expect(ownHoursPatch(ownHoursOf(STORED))).toEqual({
      workStart: '07:00',
      workEnd: '15:00',
      breakStart: '11:00',
      breakMinutes: 30,
      breakBufferMinutes: 5,
    });
    expect(
      ownHoursPatch({
        workStart: '930',
        workEnd: '18:00',
        breakStart: '',
        breakMinutes: '',
        breakBufferMinutes: '',
      }),
    ).toEqual({
      workStart: '09:30',
      workEnd: '18:00',
      breakStart: null,
      breakMinutes: null,
      breakBufferMinutes: null,
    });
  });

  it('sums up the own break', () => {
    expect(ownBreakSummary(ownHoursOf(STORED))).toBe(
      'Starts 11:00\u00a0am\u00a0· 30 min\u00a0· 5 min buffer',
    );
    expect(ownBreakSummary(ownHoursOf({ ...STORED, ...NO_OWN }))).toBe("Shop's break");
  });
});

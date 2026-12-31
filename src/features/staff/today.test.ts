/**
 * Today's grouping (copied with `today.ts` from the Stockkart Team app) and the one-row save.
 */
import { describe, expect, it } from 'vitest';

import { dayRow } from '../../../test-support/staff';

import {
  bulkNeedsReason,
  canMarkRow,
  cleanSessions,
  isIn,
  isNotIn,
  markBody,
  matches,
  mergeRows,
  pickedMark,
  registerRows,
  rowLine,
  sessionsOf,
  sessionsText,
  todayCounts,
  workedText,
} from './today';

describe('sessions (punches alternate IN/OUT)', () => {
  it('uses the stored mark first, then the app punches, then the single pair', () => {
    expect(sessionsOf(dayRow({ sessions: [{ in: '09:00', out: '13:00' }] }))).toEqual([
      { in: '09:00', out: '13:00' },
    ]);
    expect(sessionsOf(dayRow({ punchSessions: [{ in: '09:10' }] }))).toEqual([{ in: '09:10' }]);
    expect(sessionsOf(dayRow({ inTime: '08:00', outTime: null }))).toEqual([
      { in: '08:00', out: null },
    ]);
    expect(sessionsOf(dayRow())).toEqual([]);
  });

  it('is in when the last pair has no OUT and the day is not a missing check-out', () => {
    expect(isIn(dayRow({ punchSessions: [{ in: '09:00', out: '13:00' }, { in: '14:00' }] }))).toBe(
      true,
    );
    expect(isIn(dayRow({ punchSessions: [{ in: '09:00' }], missingCheckOut: true }))).toBe(false);
    expect(isNotIn(dayRow())).toBe(true);
    expect(isNotIn(dayRow({ punchSessions: [{ in: '09:00' }] }))).toBe(false);
  });

  it('writes pairs and the server worked time in words', () => {
    expect(sessionsText([{ in: '09:00', out: '13:05' }, { in: '14:00' }])).toBe(
      '09:00–13:05, 14:00–',
    );
    expect(workedText(370)).toBe('6 h 10 m');
    expect(workedText(120)).toBe('2 h');
    expect(workedText(45)).toBe('45 m');
    expect(workedText(0)).toBeNull();
    expect(
      rowLine(
        dayRow({
          status: 'PRESENT',
          source: 'MARK',
          late: true,
          sessions: [{ in: '09:20', out: '18:00' }],
          workedMinutes: 520,
        }),
      ),
    ).toBe('Present · Late · 09:20–18:00 · 8 h 40 m');
  });

  it('cleans typed sessions: in order, only the last may be open', () => {
    expect(
      cleanSessions([
        { in: '09:00', out: '13:00' },
        { in: '14:00', out: '' },
      ]),
    ).toEqual([{ in: '09:00', out: '13:00' }, { in: '14:00' }]);
    expect(
      cleanSessions([
        { in: '09:00', out: '' },
        { in: '14:00', out: '18:00' },
      ]),
    ).toBeNull();
    expect(cleanSessions([{ in: '13:00', out: '12:00' }])).toBeNull();
    expect(cleanSessions([{ in: '25:00', out: '' }])).toBeNull();
  });
});

describe('counts and filters', () => {
  const rows = [
    dayRow({ employeeId: 'a', status: 'PRESENT', source: 'MARK' }),
    dayRow({ employeeId: 'b' }),
    dayRow({ employeeId: 'c', status: 'LEAVE' }),
    dayRow({ employeeId: 'd', punchSessions: [{ in: '09:00' }] }),
    dayRow({ employeeId: 'x', status: 'NOT_EMPLOYED' }),
  ];

  it('leaves out people not employed that day and counts the rest', () => {
    const shown = registerRows(rows);
    expect(shown.map((r) => r.employeeId)).toEqual(['a', 'b', 'c', 'd']);
    expect(todayCounts(shown)).toEqual({ ALL: 4, IN: 2, NOT_IN: 1, LEAVE: 1 });
    expect(matches(shown[2], 'LEAVE')).toBe(true);
  });

  it('asks for a reason for mark-all only when someone left uses the app', () => {
    expect(bulkNeedsReason(rows)).toBe(false);
    expect(bulkNeedsReason([dayRow({ markReasonRequired: true })])).toBe(true);
    expect(bulkNeedsReason([dayRow({ status: 'PRESENT', markReasonRequired: true })])).toBe(false);
  });
});

describe('one-row save', () => {
  it('sends the row back whole: its own sessions and note, the new status', () => {
    const row = dayRow({
      status: 'PRESENT',
      source: 'MARK',
      sessions: [{ in: '09:00', out: '18:00' }],
      note: 'came early',
    });
    expect(markBody(row, 'HALF_DAY')).toEqual({
      employeeId: 'e1',
      date: '2026-12-31',
      status: 'HALF_DAY',
      note: 'came early',
      sessions: [{ in: '09:00', out: '18:00' }],
    });
    expect(markBody(row, 'UNMARKED').sessions).toBeNull();
  });

  it('adds the reason only when given, and never resends app punches as a mark', () => {
    const row = dayRow({ punchSessions: [{ in: '09:00' }], markReasonRequired: true });
    expect(markBody(row, 'PRESENT', { reason: 'OTHER', reasonText: 'phone lost' })).toEqual({
      employeeId: 'e1',
      date: '2026-12-31',
      status: 'PRESENT',
      note: null,
      sessions: null,
      reason: 'OTHER',
      reasonText: 'phone lost',
    });
  });

  it('a full-day leave, a locked day or a locked row is not marked by hand', () => {
    expect(canMarkRow(dayRow({ status: 'LEAVE' }), false)).toBe(false);
    expect(canMarkRow(dayRow({ status: 'LEAVE', halfDayLeave: true }), false)).toBe(true);
    expect(canMarkRow(dayRow(), true)).toBe(false);
    expect(canMarkRow(dayRow({ locked: true }), false)).toBe(false);
    expect(canMarkRow(dayRow(), false)).toBe(true);
  });

  it('shows the picked chip only for a hand mark, and merges the saved row', () => {
    expect(pickedMark(dayRow({ status: 'ABSENT', source: 'MARK' }))).toBe('ABSENT');
    expect(pickedMark(dayRow({ status: 'PRESENT', source: 'NONE' }))).toBeNull();
    const saved = dayRow({ employeeId: 'b', status: 'ABSENT', source: 'MARK' });
    expect(mergeRows([dayRow({ employeeId: 'a' }), dayRow({ employeeId: 'b' })], [saved])[1]).toBe(
      saved,
    );
  });
});

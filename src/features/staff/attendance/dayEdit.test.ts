import { describe, expect, it } from 'vitest';

import type { DayHistory, DayPunch } from '../../../api/staffAttendanceCalls';
import { dayRow } from '../../../../test-support/staff';
import {
  awayLines,
  canEditDay,
  cleanSessions,
  dayHeadline,
  draftChanged,
  draftOf,
  historyLines,
  markedStatus,
  nextMorningFlags,
  punchLines,
  reasonWords,
  saveBody,
  sessionsLine,
  sessionsProblem,
  storedSessions,
  toSaveStatus,
  workDayMinutes,
  workedLine,
} from './dayEdit';

const TWO = [
  { in: '09:00', out: '13:00' },
  { in: '14:00', out: '18:00' },
];

describe('the draft of a day', () => {
  it('starts from the stored mark, with one blank row when there are no times', () => {
    expect(draftOf(dayRow())).toEqual({
      status: 'UNMARKED',
      sessions: [{ in: '', out: '' }],
      note: '',
    });
    const row = dayRow({ status: 'PRESENT', source: 'MARK', sessions: TWO, note: 'ok' });
    expect(draftOf(row)).toEqual({ status: 'PRESENT', sessions: TWO, note: 'ok' });
    expect(storedSessions(dayRow({ inTime: '09:00', outTime: null }))).toEqual([
      { in: '09:00', out: null },
    ]);
  });

  it('on half-day leave the mark is the other half', () => {
    const row = dayRow({ status: 'LEAVE', halfDayLeave: true, otherHalf: 'PRESENT' });
    expect(markedStatus(row)).toBe('PRESENT');
    expect(canEditDay(row, false)).toBe(true);
    expect(dayHeadline(row)).toBe('Half-day leave, other half Present');
  });

  it('a full-day leave, a locked month and a day not employed cannot be marked', () => {
    expect(canEditDay(dayRow({ status: 'LEAVE' }), false)).toBe(false);
    expect(canEditDay(dayRow(), true)).toBe(false);
    expect(canEditDay(dayRow({ locked: true }), false)).toBe(false);
    expect(canEditDay(dayRow({ status: 'NOT_EMPLOYED' }), false)).toBe(false);
    expect(toSaveStatus('LEAVE')).toBeNull();
    expect(toSaveStatus('HALF_DAY')).toBe('HALF_DAY');
  });

  it('knows when something was changed (times typed as 9:00 are the same time)', () => {
    const row = dayRow({ status: 'PRESENT', source: 'MARK', sessions: TWO });
    const draft = draftOf(row);
    expect(draftChanged(row, draft)).toBe(false);
    expect(draftChanged(row, { ...draft, sessions: [{ in: '9:00', out: '13:00' }, TWO[1]] })).toBe(
      false,
    );
    expect(draftChanged(row, { ...draft, note: 'late bus' })).toBe(true);
    expect(draftChanged(row, { ...draft, sessions: [TWO[0]] })).toBe(true);
    expect(draftChanged(row, { ...draft, status: 'ABSENT' })).toBe(true);
  });
});

describe('the server rules for sessions', () => {
  it('accepts one blank row, an open last session and a lone check-out when allowed', () => {
    expect(sessionsProblem([{ in: '', out: '' }])).toBeNull();
    expect(sessionsProblem([TWO[0], { in: '14:00', out: '' }])).toBeNull();
    expect(sessionsProblem([{ in: '', out: '18:00' }], { outOnly: true })).toBeNull();
    expect(sessionsProblem([{ in: '', out: '18:00' }])).toMatchObject({ index: 0, field: 'in' });
  });

  it('points at the box that is wrong', () => {
    expect(sessionsProblem([{ in: '25:00', out: '' }])).toEqual({
      index: 0,
      field: 'in',
      message: 'Type a time like 09:30',
    });
    expect(sessionsProblem([{ in: '09:00', out: '' }, TWO[1]])).toMatchObject({
      index: 0,
      field: 'out',
    });
    expect(sessionsProblem([TWO[0], { in: '', out: '' }])).toMatchObject({ index: 1, field: 'in' });
    // Overlap: the second check-in is before the first check-out.
    expect(sessionsProblem([TWO[0], { in: '12:30', out: '18:00' }])).toEqual({
      index: 1,
      field: 'in',
      message: 'Must be after the time before it',
    });
    expect(sessionsProblem([{ in: '18:00', out: '09:00' }])).toMatchObject({
      index: 0,
      field: 'out',
    });
    expect(sessionsProblem([{ in: '09:00', out: '09:00' }])).not.toBeNull();
  });

  it('with night hours a time before the cutoff is the next morning', () => {
    const night = { nextMorningBefore: '12:00' };
    expect(sessionsProblem([{ in: '21:00', out: '05:30' }], night)).toBeNull();
    expect(workDayMinutes(['21:00', '05:30'], '12:00')).toEqual([1260, 1770]);
    expect(nextMorningFlags(['21:00', '05:30'], '12:00')).toEqual([false, true]);
    // Next morning already, then an earlier time: not after the one before.
    expect(
      sessionsProblem(
        [
          { in: '21:00', out: '05:30' },
          { in: '05:00', out: '' },
        ],
        night,
      )?.message,
    ).toBe('Must be after the time before it (a time before 12:00 is the next morning)');
    expect(sessionsLine([{ in: '21:00', out: '05:30' }], '12:00')).toBe('21:00–05:30 (+1)');
  });

  it('refuses a time later than now only when told the latest minute', () => {
    expect(sessionsProblem([{ in: '09:00', out: '18:00' }], { latest: 600 })).toEqual({
      index: 0,
      field: 'out',
      message: 'A time today cannot be later than now',
    });
    expect(sessionsProblem([{ in: '09:00', out: '' }], { latest: 600 })).toBeNull();
  });
});

describe('what a save sends', () => {
  const row = dayRow({ status: 'PRESENT', source: 'MARK', sessions: TWO, note: 'ok' });

  it('keeps several sessions whole and normalises the times', () => {
    const draft = { ...draftOf(row), sessions: [{ in: '9:05', out: '1300' }, TWO[1]] };
    expect(saveBody(row, draft, 'PRESENT')).toEqual({
      employeeId: 'e1',
      date: '2026-12-31',
      status: 'PRESENT',
      note: 'ok',
      sessions: [
        { in: '09:05', out: '13:00' },
        { in: '14:00', out: '18:00' },
      ],
      inTime: null,
      outTime: null,
    });
  });

  it('drops the times for Absent and for a cleared mark, and adds the reason', () => {
    const draft = draftOf(row);
    expect(saveBody(row, draft, 'ABSENT')).toMatchObject({ sessions: null, note: 'ok' });
    expect(saveBody(row, draft, 'UNMARKED', { reason: 'OTHER', reasonText: 'wrong day' })).toEqual({
      employeeId: 'e1',
      date: '2026-12-31',
      status: 'UNMARKED',
      note: null,
      sessions: null,
      inTime: null,
      outTime: null,
      reason: 'OTHER',
      reasonText: 'wrong day',
    });
  });

  it('a lone check-out goes as the single pair', () => {
    const draft = { status: 'PRESENT' as const, sessions: [{ in: '', out: '18:00' }], note: '' };
    expect(saveBody(row, draft, 'PRESENT')).toMatchObject({
      sessions: null,
      inTime: null,
      outTime: '18:00',
      note: null,
    });
    expect(cleanSessions([{ in: '', out: '' }])).toEqual([]);
  });
});

describe('what the server knows about the day', () => {
  it('writes the sessions, the worked time and the away stretches', () => {
    expect(sessionsLine([TWO[0], { in: '14:00', out: null }])).toBe('09:00–13:00, from 14:00');
    expect(
      workedLine({
        ...dayRow({ workedMinutes: 495 }),
        breakDeductedMinutes: 45,
        overtimeMinutes: 0,
      }),
    ).toBe('8 h 15 m worked\u00a0· 45 m break taken off');
    expect(workedLine(dayRow())).toBeNull();
    expect(
      awayLines(
        dayRow({
          awaySessions: [
            { from: '14:05', to: '14:30' },
            { from: '16:00', to: null },
          ],
        }),
      ),
    ).toEqual(['Away 14:05–14:30 (25 m)', 'Away from 16:00']);
  });

  it('describes a punch: time, direction, source, distance and flags once', () => {
    const punch: DayPunch = {
      id: 'p1',
      employeeId: 'e1',
      at: '2026-12-31T03:32:00Z',
      time: '09:02',
      localDate: '2026-12-31',
      source: 'BIOMETRIC_APP',
      direction: 'IN',
      distanceMetres: 412.4,
      accuracyMetres: 20,
      flags: ['OUTSIDE_SHOP', 'LOW_ACCURACY', 'NO_LOCATION', 'LOCKED_PERIOD'],
      deviceModel: 'Pixel 7',
    };
    expect(punchLines(punch)).toEqual({
      label: '09:02\u00a0· In\u00a0· From the app',
      line: '412 m from the shop\u00a0· Outside the shop\u00a0· Location unclear\u00a0· Pixel 7',
    });
    expect(punchLines({ ...punch, direction: 'OUT', source: 'REQUEST', flags: [] }).label).toBe(
      '09:02\u00a0· Out\u00a0· Approved request',
    );
  });

  it('tells the history newest first, ending with the first mark', () => {
    const history: DayHistory = {
      employeeId: 'e1',
      date: '2026-12-30',
      status: 'PRESENT',
      source: 'BULK_PRESENT',
      markedAt: '2026-12-30T12:30:00Z',
      markedByUserId: 'u1',
      actorName: 'Rakesh Sharma',
      events: [
        {
          action: 'ATTENDANCE_SET',
          actorUserId: 'u2',
          actorName: null,
          at: '2026-12-31T04:30:00Z',
          before: { status: 'ABSENT' },
          after: { status: 'PRESENT' },
          reason: 'OTHER: came late',
        },
        {
          action: 'ATTENDANCE_BULK_SET',
          actorUserId: 'u1',
          actorName: 'Rakesh Sharma',
          at: '2026-12-30T12:30:00Z',
          before: null,
          after: null,
          reason: 'FORGOT_PHONE',
        },
      ],
      shiftName: null,
    };
    expect(historyLines(history)).toEqual([
      {
        label: 'Mark changed: Absent → Present',
        line: '31\u00a0Dec\u00a02026, 10:00\u00a0am by someone\u00a0· came late',
      },
      {
        label: 'Marked with others',
        line: '30\u00a0Dec\u00a02026, 6:00\u00a0pm by Rakesh Sharma\u00a0· Forgot phone',
      },
      {
        label: 'First marked with “Mark as Present”',
        line: '30\u00a0Dec\u00a02026, 6:00\u00a0pm by Rakesh Sharma',
      },
    ]);
    expect(reasonWords(null)).toBeNull();
    expect(reasonWords('NO_NETWORK')).toBe('No network');
  });
});

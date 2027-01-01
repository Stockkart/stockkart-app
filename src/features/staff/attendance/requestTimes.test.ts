import { describe, expect, it } from 'vitest';

import type { AttendanceRequestFull } from '../../../api/staffAttendanceCalls';
import {
  approveBody,
  approveProblem,
  askedSessions,
  askReasonText,
  latestMinute,
  markedLine,
  requestStatusText,
  requestTimesLine,
  timesChanged,
} from './requestTimes';

const REQUEST: AttendanceRequestFull = {
  id: 'a1',
  employeeId: 'e2',
  employeeCode: 'EMP-002',
  employeeName: 'Asha',
  date: '2026-12-30',
  checkIn: '09:00',
  checkOut: '18:00',
  reason: 'FORGOT',
  note: null,
  status: 'PENDING',
  createdAt: '2026-12-30T12:00:00Z',
  sessions: [
    { in: '09:00', out: '13:00' },
    { in: '14:00', out: '18:00' },
  ],
  approvedCheckIn: null,
  approvedCheckOut: null,
  decisionNote: null,
  decidedAt: null,
  approvedSessions: null,
  nextMorningBefore: null,
};
const PAIR: AttendanceRequestFull = { ...REQUEST, sessions: null };
const OUT_ONLY: AttendanceRequestFull = { ...PAIR, checkIn: null };
// 1 Jan 2027, 10:00 IST.
const NOW = Date.parse('2027-01-01T04:30:00Z');

describe('approving with corrected times', () => {
  it('starts from every session the worker asked for', () => {
    expect(askedSessions(REQUEST)).toEqual([
      { in: '09:00', out: '13:00' },
      { in: '14:00', out: '18:00' },
    ]);
    expect(askedSessions(PAIR)).toEqual([{ in: '09:00', out: '18:00' }]);
    expect(askedSessions(OUT_ONLY)).toEqual([{ in: '', out: '18:00' }]);
  });

  it('nothing changed is approved as asked, with only the note', () => {
    expect(approveBody(REQUEST, askedSessions(REQUEST), '')).toEqual({});
    expect(approveBody(REQUEST, askedSessions(REQUEST), ' ok ')).toEqual({ note: 'ok' });
    expect(timesChanged(REQUEST, askedSessions(REQUEST))).toBe(false);
  });

  it('a change sends all the sessions, so none is lost', () => {
    const sessions = [
      { in: '09:10', out: '13:00' },
      { in: '14:00', out: '18:00' },
    ];
    expect(approveBody(REQUEST, sessions, 'fixed')).toEqual({
      note: 'fixed',
      sessions: [
        { in: '09:10', out: '13:00' },
        { in: '14:00', out: '18:00' },
      ],
    });
    // A single asked pair that is corrected also goes as one session.
    expect(approveBody(PAIR, [{ in: '09:10', out: '' }], '')).toEqual({
      sessions: [{ in: '09:10', out: null }],
    });
  });

  it('a lone check-out goes as the pair, only when no check-in was asked', () => {
    expect(approveBody(OUT_ONLY, [{ in: '', out: '17:30' }], '')).toEqual({ checkOut: '17:30' });
    expect(approveProblem(OUT_ONLY, [{ in: '', out: '17:30' }], NOW)).toBeNull();
    expect(approveProblem(PAIR, [{ in: '', out: '17:30' }], NOW)).toMatchObject({
      index: 0,
      field: 'in',
    });
  });

  it('needs at least one time, in order, and not later than now for today', () => {
    expect(approveProblem(PAIR, [{ in: '', out: '' }], NOW)?.message).toBe(
      'Type the check-in time, the check-out time, or both',
    );
    expect(approveProblem(REQUEST, askedSessions(REQUEST), NOW)).toBeNull();
    const today = { ...PAIR, date: '2027-01-01' };
    expect(approveProblem(today, [{ in: '09:00', out: '18:00' }], NOW)?.message).toBe(
      'A time today cannot be later than now',
    );
    expect(approveProblem(today, [{ in: '09:00', out: '' }], NOW)).toBeNull();
  });

  it('knows how far into the request day "now" is', () => {
    expect(latestMinute('2027-01-01', NOW)).toBe(600);
    expect(latestMinute('2026-12-31', NOW)).toBe(2040);
    expect(latestMinute('2026-12-30', NOW)).toBeNull();
  });
});

describe('the words of a request', () => {
  it('writes the asked times, and the marked ones only when they differ', () => {
    expect(requestTimesLine(REQUEST)).toBe('09:00–13:00, 14:00–18:00');
    expect(requestTimesLine(PAIR)).toBe('09:00–18:00');
    expect(requestTimesLine(OUT_ONLY)).toBe('check-out 18:00');
    const same = {
      ...PAIR,
      status: 'APPROVED' as const,
      approvedCheckIn: '09:00',
      approvedCheckOut: '18:00',
    };
    expect(markedLine(same)).toBeNull();
    expect(markedLine({ ...same, approvedCheckIn: '09:10' })).toBe('Marked 09:10–18:00');
    expect(markedLine(PAIR)).toBeNull();
  });

  it('uses plain words for status and reason', () => {
    expect(requestStatusText('PENDING')).toBe('Waiting');
    expect(requestStatusText('WITHDRAWN')).toBe('Taken back');
    expect(askReasonText('NO_INTERNET')).toBe('No internet');
    expect(askReasonText('SOMETHING_NEW')).toBe('Other');
  });
});

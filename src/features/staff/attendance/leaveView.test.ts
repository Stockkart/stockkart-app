import { describe, expect, it } from 'vitest';

import type { LeaveRequestFull } from '../../../api/staffAttendanceCalls';
import {
  balanceLeft,
  balanceLine,
  balancesFileName,
  leaveActions,
  leaveConsequence,
  leaveLine,
  leaveNotes,
  leaveStatusText,
  leaveStatusTone,
  leaveYears,
} from './leaveView';

const LEAVE: LeaveRequestFull = {
  id: 'l1',
  employeeId: 'e1',
  employeeCode: 'EMP-001',
  employeeName: 'Ravi',
  leaveTypeId: 'lt1',
  leaveTypeName: 'Casual',
  fromDate: '2027-01-02',
  toDate: '2027-01-03',
  halfDay: false,
  days: 2,
  reason: 'Family function',
  status: 'PENDING',
  origin: 'SELF_SERVICE',
  leaveYear: '2027',
  createdAt: '2026-12-29T10:00:00Z',
  cancelRequestedAt: null,
  cancelReason: null,
  decisionNote: null,
  decidedAt: null,
  cancelDecisionNote: null,
};
const ALL = { decide: true, cancel: true };
const MARKER = { decide: false, cancel: true };
const VIEWER = { decide: false, cancel: false };

describe('leave requests', () => {
  it('writes a request in one line', () => {
    expect(leaveLine(LEAVE)).toBe(
      'Casual\u00a0· 2\u00a0Jan\u00a02027 to 3\u00a0Jan\u00a02027\u00a0· 2 days',
    );
    expect(leaveLine({ ...LEAVE, toDate: '2027-01-02', halfDay: true, days: 0.5 })).toBe(
      'Casual\u00a0· 2\u00a0Jan\u00a02027\u00a0· Half day',
    );
    expect(leaveLine({ ...LEAVE, leaveTypeName: null, toDate: '2027-01-02', days: 1 })).toBe(
      'Leave\u00a0· 2\u00a0Jan\u00a02027\u00a0· 1 day',
    );
  });

  it('offers what the server would allow this login', () => {
    expect(leaveActions(LEAVE, ALL)).toEqual(['approve', 'reject', 'cancel']);
    expect(leaveActions(LEAVE, MARKER)).toEqual(['cancel']);
    expect(leaveActions(LEAVE, VIEWER)).toEqual([]);
    const approved = { ...LEAVE, status: 'APPROVED' as const };
    expect(leaveActions(approved, ALL)).toEqual(['cancel']);
    const asked = { ...LEAVE, status: 'CANCEL_REQUESTED' as const };
    expect(leaveActions(asked, ALL)).toEqual(['approve-cancel', 'keep']);
    expect(leaveActions(asked, MARKER)).toEqual(['cancel']);
    expect(leaveActions({ ...LEAVE, status: 'REJECTED' }, ALL)).toEqual([]);
    expect(leaveActions({ ...LEAVE, status: 'CANCELLED' }, ALL)).toEqual([]);
  });

  it('says what happens to the days', () => {
    const approved = { ...LEAVE, status: 'APPROVED' as const };
    expect(leaveConsequence('cancel', LEAVE)).toBeNull();
    expect(leaveConsequence('cancel', approved)).toContain('go back to the balance');
    expect(leaveConsequence('approve-cancel', approved)).toContain('go back to the balance');
    expect(leaveConsequence('keep', approved)).toBe('The leave stays approved and they are told.');
    expect(leaveConsequence('approve', LEAVE)).toBeNull();
  });

  it('lists each note for what it is', () => {
    expect(leaveNotes(LEAVE)).toEqual(['Reason: Family function']);
    expect(
      leaveNotes({
        ...LEAVE,
        reason: null,
        decisionNote: 'ok',
        cancelReason: 'plans changed',
        cancelDecisionNote: 'fine',
      }),
    ).toEqual(['Note: ok', 'Why cancel: plans changed', 'Note on the cancellation: fine']);
  });

  it('names and tints a status', () => {
    expect(leaveStatusText('CANCEL_REQUESTED')).toBe('Cancel asked');
    expect(leaveStatusText('ALL')).toBe('All');
    expect(leaveStatusTone('PENDING')).toBe('warning');
    expect(leaveStatusTone('APPROVED')).toBe('success');
    expect(leaveStatusTone('REJECTED')).toBe('danger');
    expect(leaveStatusTone('CANCELLED')).toBe('neutral');
  });
});

describe('leave left', () => {
  const casual = {
    leaveTypeId: 'lt1',
    leaveTypeName: 'Casual',
    paid: true,
    quota: 6,
    used: 4,
    available: 2,
  };
  const unpaid = { ...casual, paid: false, quota: null, used: 1.5, available: null };

  it('shows the server numbers, and "No limit" for a type without a quota', () => {
    expect(balanceLeft(casual)).toBe('2 left');
    expect(balanceLine(casual)).toBe('Paid\u00a0· 4 used of 6');
    expect(balanceLeft(unpaid)).toBe('No limit');
    expect(balanceLine(unpaid)).toBe('Unpaid\u00a0· 1.5 used');
  });

  it('names the leave years the way the server does', () => {
    expect(leaveYears('2027')).toEqual(['2027', '2026', '2025']);
    expect(leaveYears('2026-27')).toEqual(['2026-27', '2025-26', '2024-25']);
    expect(leaveYears('1999-00', 2)).toEqual(['1999-00', '1998-99']);
    expect(leaveYears('')).toEqual([]);
    expect(balancesFileName('2026-27')).toBe('leave-balances-2026-27.xlsx');
  });
});

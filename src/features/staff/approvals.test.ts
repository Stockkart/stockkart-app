/**
 * The Requests inbox's rows (copied with `approvals.ts` from the Stockkart Team app, adapted to
 * this app's contracts): which lists a login reads, one list oldest first, the chips and counts.
 */
import { describe, expect, it } from 'vitest';

import type {
  AttendanceRequest,
  JoinRequestRow,
  LeaveRequest,
  ProfileChange,
} from '../../api/contracts';
import {
  approvalCounts,
  approvalItems,
  approvalKindsFor,
  filtered,
  filtersFor,
  waitingCount,
  type ApprovalLists,
} from './approvals';

const leave = (id: string, createdAt: string, extra: Partial<LeaveRequest> = {}): LeaveRequest =>
  ({
    id,
    employeeId: 'e1',
    employeeName: 'Ravi Kumar',
    employeeCode: 'EMP-001',
    leaveTypeId: 'lt1',
    leaveTypeName: 'Casual',
    fromDate: '2027-01-04',
    toDate: '2027-01-05',
    halfDay: false,
    days: 2,
    status: 'PENDING',
    createdAt,
    ...extra,
  } as LeaveRequest);

const attendance = {
  id: 'a1',
  employeeId: 'e2',
  employeeName: 'Asha Devi',
  date: '2026-12-26',
  checkIn: '09:00',
  checkOut: '18:00',
  reason: 'FORGOT',
  status: 'PENDING',
  createdAt: '2026-12-26T12:00:00Z',
} as AttendanceRequest;

const change = {
  id: 'p1',
  employeeId: 'e2',
  employeeName: 'Asha Devi',
  requested: { name: 'Asha Devi Rao', phone: '9876500003' },
  before: { name: 'Asha Devi', phone: '9876500003' },
  status: 'PENDING',
  createdAt: '2026-12-20T10:00:00Z',
} as ProfileChange;

const join: JoinRequestRow = {
  id: 'j1',
  name: 'Meena',
  phone: '9876500009',
  email: 'meena@example.in',
  photoUrl: null,
  requestedAt: '2026-12-27T08:00:00Z',
  status: 'PENDING',
  hasPossibleMatch: false,
};

const lists: ApprovalLists = {
  leave: [leave('l2', '2026-12-25T09:00:00Z'), leave('l1', '2026-12-24T09:00:00Z')],
  leaveCancel: [
    leave('c1', '2026-12-01T09:00:00Z', {
      status: 'CANCEL_REQUESTED',
      cancelRequestedAt: '2026-12-26T09:00:00Z',
    }),
  ],
  attendance: [attendance],
  profile: [change],
  join: [join],
};

describe('approvalKindsFor', () => {
  it('follows the deciding permissions; leave also needs VIEW_ATTENDANCE to list', () => {
    expect(approvalKindsFor(['APPROVE_LEAVE', 'VIEW_ATTENDANCE'])).toEqual([
      'leave',
      'leaveCancel',
    ]);
    expect(approvalKindsFor(['APPROVE_LEAVE'])).toEqual([]);
    expect(approvalKindsFor(['MARK_ATTENDANCE'])).toEqual(['attendance']);
    expect(approvalKindsFor(['ADD_EDIT_EMPLOYEES'])).toEqual(['profile', 'join']);
    expect(approvalKindsFor(['VIEW_ATTENDANCE', 'VIEW_EMPLOYEES', 'SELF_CHECK_IN'])).toEqual([]);
  });
});

describe('approvalItems', () => {
  it('is one list, oldest asked first; a cancel request counts from when it was asked', () => {
    expect(approvalItems(lists).map((i) => `${i.kind}:${i.id}`)).toEqual([
      'profile:p1',
      'leave:l1',
      'leave:l2',
      'leaveCancel:c1',
      'attendance:a1',
      'join:j1',
    ]);
  });

  it('skips lists that were not read', () => {
    expect(
      approvalItems({ ...lists, leave: null, leaveCancel: null, profile: null, join: null }),
    ).toHaveLength(1);
  });

  it('falls back to the code, then to "No name"', () => {
    const [item] = approvalItems({
      leave: [leave('l9', '2026-12-25T09:00:00Z', { employeeName: null, employeeCode: 'EMP-009' })],
      leaveCancel: null,
      attendance: null,
      profile: null,
      join: [{ ...join, name: null }],
    });
    expect(item.name).toBe('EMP-009');
    expect(
      approvalItems({ ...lists, leave: null, join: [{ ...join, name: null }] }).pop()?.name,
    ).toBe('No name');
  });
});

describe('chips', () => {
  it('counts per group, leave and cancel together', () => {
    expect(approvalCounts(approvalItems(lists))).toEqual({
      ALL: 6,
      LEAVE: 3,
      ATTENDANCE: 1,
      PROFILE: 1,
      JOIN: 1,
    });
  });

  it('filters to one group', () => {
    expect(filtered(approvalItems(lists), 'LEAVE').map((i) => i.id)).toEqual(['l1', 'l2', 'c1']);
    expect(filtered(approvalItems(lists), 'ALL')).toHaveLength(6);
  });

  it('shows only the chips a login can use', () => {
    expect(filtersFor(approvalKindsFor(['APPROVE_LEAVE', 'VIEW_ATTENDANCE']))).toEqual([
      'ALL',
      'LEAVE',
    ]);
    expect(
      filtersFor(
        approvalKindsFor([
          'APPROVE_LEAVE',
          'VIEW_ATTENDANCE',
          'MARK_ATTENDANCE',
          'ADD_EDIT_EMPLOYEES',
        ]),
      ),
    ).toEqual(['ALL', 'LEAVE', 'ATTENDANCE', 'PROFILE', 'JOIN']);
  });

  it('the waiting badge adds up the server totals, not the rows on screen', () => {
    expect(waitingCount({ leave: 120, leaveCancel: 1, attendance: 60, profile: 2, join: 3 })).toBe(
      186,
    );
    expect(waitingCount({ attendance: null })).toBe(0);
  });
});

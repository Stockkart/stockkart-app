import { describe, expect, it } from 'vitest';

import { LINE, RUN } from '../../../test-support/staff';

import type { Advance } from '../../api/contracts';
import {
  addPeriod,
  advanceOrder,
  lineActions,
  lineCounts,
  lineName,
  monthAction,
  payDateRange,
  payslipFileName,
  periodLabel,
  startablePeriods,
} from './payroll';
import { staffGate } from './staffAccess';

const owner = staffGate({
  role: 'OWNER',
  owner: true,
  hr: {
    permissions: ['RUN_PAYROLL', 'RECORD_PAYMENTS', 'VIEW_SALARIES', 'VIEW_EMPLOYEES'],
    employeeId: null,
  },
});

describe('salary months', () => {
  it('names a month and moves across years', () => {
    expect(periodLabel('2026-11')).toBe('Nov\u00a02026');
    expect(periodLabel('2026-13')).toBe('2026-13');
    expect(periodLabel('bad')).toBe('bad');
    expect(addPeriod('2026-01', -1)).toBe('2025-12');
    expect(addPeriod('2026-12', 1)).toBe('2027-01');
  });

  it('offers the current month and the eleven before it that have no run yet', () => {
    expect(startablePeriods('2026-12', [RUN])).toEqual([
      '2026-12',
      '2026-10',
      '2026-09',
      '2026-08',
      '2026-07',
      '2026-06',
      '2026-05',
      '2026-04',
      '2026-03',
      '2026-02',
      '2026-01',
    ]);
    expect(startablePeriods(null, [])).toEqual([]);
  });

  it('a draft offers Finalise to someone who runs payroll, and nothing else on the phone', () => {
    expect(monthAction({ ...RUN, status: 'DRAFT' }, owner)).toBe('finalise');
    expect(monthAction(RUN, owner)).toBeNull();
    const payer = staffGate({
      role: 'ADMIN',
      owner: false,
      hr: { permissions: ['RECORD_PAYMENTS'], employeeId: null },
    });
    expect(monthAction({ ...RUN, status: 'DRAFT' }, payer)).toBeNull();
  });
});

describe('a person in a month', () => {
  it('pay when finalised and not paid; undo and payslip once paid', () => {
    expect(lineActions(RUN, LINE, owner)).toEqual({ pay: true, undo: false, payslip: true });
    expect(lineActions(RUN, { ...LINE, paymentStatus: 'PAID' }, owner)).toEqual({
      pay: false,
      undo: true,
      payslip: true,
    });
    expect(lineActions({ ...RUN, status: 'DRAFT' }, LINE, owner)).toEqual({
      pay: false,
      undo: false,
      payslip: false,
    });
  });

  it('counts people per chip and names a line', () => {
    expect(lineCounts([LINE, { ...LINE, id: 'l2', paymentStatus: 'PAID' }])).toEqual({
      ALL: 2,
      UNPAID: 1,
      PAID: 1,
    });
    expect(
      lineName({ ...LINE, employeeSnapshot: { name: null, code: 'EMP-9', designation: null } }),
    ).toBe('EMP-9');
  });

  it('the payment date starts on the run first day (not the 1st), the file name is ours', () => {
    expect(payDateRange({ ...RUN, fromDate: '2026-10-26' }, '2026-12-31')).toEqual({
      min: '2026-10-26',
      max: '2026-12-31',
    });
    expect(payslipFileName('EMP-004', '2026-11')).toBe('payslip-EMP-004-2026-11.pdf');
    expect(payslipFileName('A/B 1', '2026-11')).toBe('payslip-A-B-1-2026-11.pdf');
    expect(payslipFileName(null, '')).toBe('payslip-salary.pdf');
  });
});

describe('advanceOrder', () => {
  const a = (id: string, date: string, extra: Partial<Advance> = {}): Advance =>
    ({ id, date, status: 'ACTIVE', outstanding: 100, ...extra } as Advance);
  it('still owed first, newest first within each', () => {
    expect(
      advanceOrder([
        a('old', '2026-01-01'),
        a('done', '2026-12-01', { outstanding: 0 }),
        a('new', '2026-11-01'),
        a('cancelled', '2026-12-10', { status: 'CANCELLED' }),
      ]).map((x) => x.id),
    ).toEqual(['new', 'old', 'cancelled', 'done']);
  });
});

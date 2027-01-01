import { describe, expect, it } from 'vitest';

import type { ProfileChange } from '../../../api/contracts';
import { RUN } from '../../../../test-support/staff';
import {
  changeLine,
  changesOf,
  changeStatusLabel,
  filterSummary,
  NO_FILTER,
  pairedParam,
  payslipMonths,
} from './history';

const change = (id: string, extra: Partial<ProfileChange> = {}): ProfileChange => ({
  id,
  employeeId: 'e1',
  employeeCode: 'EMP-004',
  employeeName: 'Ravi Kumar',
  requested: { name: 'Ravi Kumar', phone: '9811100002' },
  before: { name: 'Ravi', phone: '9811100001' },
  status: 'APPROVED',
  createdAt: '2026-12-01T10:00:00Z',
  note: null,
  ...extra,
});

describe('profile changes of one person', () => {
  it('picks the person out of the shop lists, newest first', () => {
    const lists = [
      [change('a', { status: 'PENDING', createdAt: '2026-12-20T10:00:00Z' })],
      [change('b'), change('other', { employeeId: 'e2' })],
      [change('c', { status: 'REJECTED', createdAt: '2026-12-10T10:00:00Z' })],
    ];
    expect(changesOf(lists, 'e1').map((c) => c.id)).toEqual(['a', 'c', 'b']);
    expect(changesOf(lists, 'nobody')).toEqual([]);
  });

  it('shows only what the change asks to change', () => {
    expect(changeLine(change('a'))).toBe(
      'Name: Ravi → Ravi Kumar\u00a0· Phone: 9811100001 → 9811100002',
    );
    expect(changeLine(change('a', { requested: { name: 'Ravi', phone: '9811100002' } }))).toBe(
      'Phone: 9811100001 → 9811100002',
    );
    expect(
      changeLine(
        change('a', { before: { name: null, phone: null }, requested: { name: 'R', phone: null } }),
      ),
    ).toBe('Name: none → R');
    expect(changeStatusLabel('WITHDRAWN')).toBe('Taken back');
    expect(changeStatusLabel('PENDING')).toBe('Waiting');
  });
});

describe('payslip months', () => {
  it('keeps finalised months inside the person’s time at the shop, newest first', () => {
    const runs = [
      RUN,
      { ...RUN, id: 'r2', period: '2026-12', status: 'DRAFT' as const },
      { ...RUN, id: 'r3', period: '2026-10' },
      { ...RUN, id: 'r0', period: '2025-01' },
    ];
    expect(
      payslipMonths(runs, { joinDate: '2025-04-01', exitDate: null }).map((r) => r.id),
    ).toEqual(['r1', 'r3']);
    expect(
      payslipMonths(runs, { joinDate: null, exitDate: '2026-10-20' }).map((r) => r.id),
    ).toEqual(['r3', 'r0']);
  });
});

describe('people filter', () => {
  it('sums up the filter and turns it into the server’s parameter', () => {
    expect(filterSummary(NO_FILTER)).toBe('');
    expect(filterSummary({ designation: 'Cashier', paired: 'NOT_PAIRED' })).toBe(
      'Cashier\u00a0· No app yet',
    );
    expect(pairedParam('ALL')).toBeNull();
    expect(pairedParam('PAIRED')).toBe(true);
    expect(pairedParam('NOT_PAIRED')).toBe(false);
  });
});

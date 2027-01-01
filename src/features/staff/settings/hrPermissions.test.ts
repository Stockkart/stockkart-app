import { describe, expect, it } from 'vitest';

import type { HrRoleGrid } from '../../../api/staffSettingsCalls';
import {
  alsoAllows,
  GRID_PERMISSIONS,
  lockedPermissions,
  neededBy,
  rowLine,
  rowOf,
  sameRow,
  togglePermission,
} from './hrPermissions';

const requires: HrRoleGrid['requires'] = {
  MARK_ATTENDANCE: ['VIEW_ATTENDANCE'],
  APPROVE_LEAVE: ['VIEW_ATTENDANCE'],
  ADD_EDIT_EMPLOYEES: ['VIEW_EMPLOYEES'],
  RUN_PAYROLL: ['VIEW_EMPLOYEES', 'VIEW_SALARIES'],
  RECORD_PAYMENTS: ['VIEW_EMPLOYEES', 'VIEW_SALARIES'],
  MANAGE_ADVANCES: ['VIEW_EMPLOYEES', 'VIEW_SALARIES'],
};

describe('the HR role grid', () => {
  it('does not offer self check-in', () => {
    expect(GRID_PERMISSIONS).toHaveLength(11);
    expect(GRID_PERMISSIONS).not.toContain('SELF_CHECK_IN');
  });

  it('switching a permission on also switches on what it needs, in the server order', () => {
    expect(togglePermission(['SEND_NOTICES'], 'RUN_PAYROLL', true, requires)).toEqual([
      'VIEW_EMPLOYEES',
      'VIEW_SALARIES',
      'RUN_PAYROLL',
      'SEND_NOTICES',
    ]);
  });

  it('switching off removes only that permission and keeps self check-in a role still holds', () => {
    const row = togglePermission(
      ['VIEW_EMPLOYEES', 'VIEW_SALARIES', 'RUN_PAYROLL', 'SELF_CHECK_IN'],
      'RUN_PAYROLL',
      false,
      requires,
    );
    expect(row).toEqual(['VIEW_EMPLOYEES', 'VIEW_SALARIES', 'SELF_CHECK_IN']);
  });

  it('locks what something else needs and says who needs it', () => {
    const row = togglePermission([], 'MARK_ATTENDANCE', true, requires);
    expect([...lockedPermissions(row, requires)]).toEqual(['VIEW_ATTENDANCE']);
    expect(neededBy('VIEW_ATTENDANCE', row, requires)).toBe('Needed by: Mark and fix attendance');
    expect(neededBy('SEND_NOTICES', row, requires)).toBeNull();
    expect(alsoAllows('RUN_PAYROLL', requires)).toBe('Also allows: View people, View salaries');
    expect(alsoAllows('SEND_NOTICES', requires)).toBeNull();
  });

  it('describes a row in a line', () => {
    expect(rowLine([])).toBe('Nothing allowed');
    expect(rowLine(['SELF_CHECK_IN'])).toBe('Nothing allowed');
    expect(rowLine(['VIEW_ATTENDANCE', 'SEND_NOTICES'])).toBe('2 of 11 allowed');
    expect(rowLine([...GRID_PERMISSIONS])).toBe('Everything allowed');
    expect(sameRow(['VIEW_ATTENDANCE'], ['VIEW_ATTENDANCE'])).toBe(true);
    expect(sameRow(['VIEW_ATTENDANCE'], [])).toBe(false);
  });

  it("gives a person's own row when they have one, else the role's", () => {
    const grid: HrRoleGrid = {
      roles: { MANAGER: ['VIEW_ATTENDANCE'] },
      requires,
      updatedAt: null,
      members: [{ userId: 'u1', role: 'MANAGER', permissions: ['SEND_NOTICES'] }],
    };
    expect(rowOf(grid, 'MANAGER')).toEqual({ row: ['VIEW_ATTENDANCE'], own: false });
    expect(rowOf(grid, 'MANAGER', 'u1')).toEqual({ row: ['SEND_NOTICES'], own: true });
    expect(rowOf(grid, 'MANAGER', 'u2')).toEqual({ row: ['VIEW_ATTENDANCE'], own: false });
    expect(rowOf({ ...grid, members: undefined }, 'CASHIER', 'u1')).toEqual({
      row: [],
      own: false,
    });
  });
});

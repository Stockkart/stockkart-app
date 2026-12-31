import { describe, expect, it } from 'vitest';

import type { HrPermission, ShopAccess, ShopEntitlements } from '../../api/contracts';
import { planLocked, staffGate, STAFF_AREAS } from './staffAccess';

const ALL: HrPermission[] = [
  'VIEW_ATTENDANCE',
  'MARK_ATTENDANCE',
  'APPROVE_LEAVE',
  'VIEW_EMPLOYEES',
  'ADD_EDIT_EMPLOYEES',
  'VIEW_SALARIES',
  'RUN_PAYROLL',
  'RECORD_PAYMENTS',
  'MANAGE_ADVANCES',
  'MANAGE_SETTINGS',
  'SELF_CHECK_IN',
  'SEND_NOTICES',
];

const access = (permissions: HrPermission[], extra: Partial<ShopAccess> = {}): ShopAccess => ({
  role: 'MANAGER',
  owner: false,
  modules: { hr: true },
  hr: { permissions, employeeId: null },
  ...extra,
});

describe('staffGate', () => {
  it('the owner sees every area', () => {
    const gate = staffGate(access(ALL, { role: 'OWNER', owner: true }));
    expect(STAFF_AREAS.filter((a) => gate.sees(a))).toEqual(STAFF_AREAS);
  });

  it('a manager with the default grid sees today, requests, people, notices and settings', () => {
    const gate = staffGate(
      access([
        'VIEW_ATTENDANCE',
        'MARK_ATTENDANCE',
        'APPROVE_LEAVE',
        'VIEW_EMPLOYEES',
        'SELF_CHECK_IN',
        'SEND_NOTICES',
      ]),
    );
    expect(STAFF_AREAS.filter((a) => gate.sees(a))).toEqual([
      'today',
      'requests',
      'people',
      'notices',
      'settings',
    ]);
    expect(gate.can('RECORD_PAYMENTS')).toBe(false);
  });

  it('a cashier with self check-in only sees nothing (settings need more than SELF_CHECK_IN)', () => {
    const gate = staffGate(access(['SELF_CHECK_IN'], { role: 'CASHIER' }));
    expect(STAFF_AREAS.filter((a) => gate.sees(a))).toEqual([]);
  });

  it('the HR module switched off means nothing, whatever the list says', () => {
    const gate = staffGate(access(ALL, { modules: { hr: false } }));
    expect(gate.hrOff).toBe(true);
    expect(gate.can('VIEW_ATTENDANCE')).toBe(false);
  });

  it('no hr block (HR not deployed) or no access read yet means nothing', () => {
    expect(staffGate(access([], { hr: null })).sees('people')).toBe(false);
    expect(staffGate(null).sees('people')).toBe(false);
  });

  it('payroll needs run or record; advances need manage advances', () => {
    expect(staffGate(access(['RECORD_PAYMENTS'])).sees('salaries')).toBe(true);
    expect(staffGate(access(['VIEW_SALARIES'])).sees('salaries')).toBe(false);
    expect(staffGate(access(['MANAGE_ADVANCES'])).sees('advances')).toBe(true);
  });
});

describe('planLocked', () => {
  const ent = (
    enforcement: ShopEntitlements['enforcement'],
    features: NonNullable<ShopEntitlements['features']>,
  ): ShopEntitlements => ({
    planCode: 'X',
    features,
    enforcement,
    expiresAt: null,
  });

  it('locks only under ENFORCE with the feature missing', () => {
    expect(planLocked('salaries', ent('ENFORCE', ['BIOMETRIC_ATTENDANCE']))).toBe(true);
    expect(planLocked('today', ent('ENFORCE', ['BIOMETRIC_ATTENDANCE']))).toBe(false);
    expect(planLocked('salaries', ent('LOG_ONLY', []))).toBe(false);
    expect(planLocked('people', ent('ENFORCE', []))).toBe(false);
    expect(planLocked('advances', null)).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';

import { STORED } from '../../../test-support/staff';

import {
  dialDigits,
  employeeCreateBody,
  employeeEditBody,
  employeeFormProblems,
  employeePatchBody,
  emptyEmployeeForm,
  formOf,
  salaryAmountOf,
} from './employeeForm';

describe('employee form', () => {
  it('checks what the server checks', () => {
    expect(
      employeeFormProblems({ ...emptyEmployeeForm(''), phone: 'abc', email: 'x', code: '-a' }),
    ).toEqual({
      name: 'Write the name',
      joinDate: 'Pick the join date',
      phone: 'This does not look like a phone number',
      email: 'This does not look like an email address',
      code: "Up to 20 letters, digits, '-', '_' or '/'",
    });
    expect(employeeFormProblems(formOf(STORED))).toEqual({});
  });

  it('a new person sends the basics, blanks as null, no pay', () => {
    const body = employeeCreateBody({
      ...emptyEmployeeForm('2026-12-31'),
      name: ' Asha ',
      phone: '98765 00001',
    });
    expect(body).toMatchObject({
      name: 'Asha',
      code: null,
      phone: '98765 00001',
      joinDate: '2026-12-31',
      payType: null,
      salaryAmount: null,
      revision: null,
    });
  });

  it('an edit sends the stored record whole, with only the basics changed (research A.4)', () => {
    const body = employeeEditBody(
      STORED,
      { ...formOf(STORED), name: 'Ravi K', designation: '', phone: '9876500099' },
      true,
    );
    expect(body).toEqual({
      name: 'Ravi K',
      code: 'EMP-004',
      designation: null,
      phone: '9876500099',
      email: 'ravi@shop.in',
      joinDate: '2025-04-01',
      userId: 'u9',
      workStart: '07:00',
      workEnd: '15:00',
      breakStart: '11:00',
      breakMinutes: 30,
      breakBufferMinutes: 5,
      awayAlertsExempt: true,
      payType: null,
      salaryAmount: null,
      salaryEffectiveFrom: null,
      paymentMethod: 'BANK',
      bankAccountNumber: '123456789012',
      ifsc: 'SBIN0001234',
      upiId: null,
      statutory: STORED.statutory,
      revision: 7,
    });
  });

  it('without view salaries: payment fields null (kept by the server), email as stored', () => {
    const body = employeeEditBody(STORED, { ...formOf(STORED), email: 'new@shop.in' }, false);
    expect(body.paymentMethod).toBeNull();
    expect(body.bankAccountNumber).toBeNull();
    expect(body.email).toBe('ravi@shop.in');
    expect(body.workStart).toBe('07:00');
    expect(employeeEditBody({ ...STORED, payHidden: true }, formOf(STORED), true).ifsc).toBeNull();
  });

  it('a new person may carry the first pay and a login, only for a login that sees salaries', () => {
    const values = { ...emptyEmployeeForm('2026-12-31'), name: 'Asha' };
    const extras = { payType: 'DAILY' as const, salaryAmount: '600', userId: 'u5' };
    expect(employeeCreateBody(values, extras, true)).toMatchObject({
      payType: 'DAILY',
      salaryAmount: 600,
      salaryEffectiveFrom: null,
      userId: 'u5',
    });
    expect(employeeCreateBody(values, extras, false)).toMatchObject({
      payType: null,
      salaryAmount: null,
      userId: null,
    });
    // a bad or empty amount sends no pay at all (the form says so before it gets here)
    expect(employeeCreateBody(values, { ...extras, salaryAmount: '' }, true).payType).toBeNull();
    expect(salaryAmountOf('12000.50')).toBe(12000.5);
    expect(salaryAmountOf('0')).toBeNull();
    expect(salaryAmountOf('1.234')).toBeNull();
    expect(salaryAmountOf('10000001')).toBeNull();
    expect(salaryAmountOf('abc')).toBeNull();
  });

  it('a patch changes only its own fields; null clears, a field left out stays as stored', () => {
    const body = employeePatchBody(STORED, { workStart: null, workEnd: null }, true);
    expect(body).toEqual({
      ...employeeEditBody(STORED, formOf(STORED), true),
      workStart: null,
      workEnd: null,
    });
    expect(employeePatchBody(STORED, { userId: null }, true).userId).toBeNull();
    expect(employeePatchBody(STORED, { awayAlertsExempt: false }, true).awayAlertsExempt).toBe(
      false,
    );
  });

  it('a patch without view salaries never sends payment, PF or a login change', () => {
    const body = employeePatchBody(
      STORED,
      {
        userId: null,
        paymentMethod: 'UPI',
        upiId: 'x@upi',
        statutory: { ...STORED.statutory!, pfOptOut: false },
        breakMinutes: 45,
      },
      false,
    );
    expect(body).toMatchObject({
      userId: 'u9',
      paymentMethod: null,
      upiId: null,
      statutory: null,
      breakMinutes: 45,
      email: 'ravi@shop.in',
      revision: 7,
    });
  });

  it('dial digits: a 10-digit Indian mobile, with or without 91', () => {
    expect(dialDigits('+91 98765 00004')).toBe('9876500004');
    expect(dialDigits('98765-00004')).toBe('9876500004');
    expect(dialDigits('12345')).toBeNull();
    expect(dialDigits(null)).toBeNull();
  });
});

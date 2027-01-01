import { describe, expect, it } from 'vitest';

import { STORED } from '../../../../test-support/staff';
import { employeePatchBody } from '../employeeForm';
import {
  paymentLine,
  paymentOf,
  paymentPatch,
  paymentProblems,
  statutoryLine,
  statutoryOf,
  statutoryPatch,
  statutoryProblems,
} from './payment';

describe('paid by', () => {
  it('shows how the person is paid', () => {
    expect(paymentLine(STORED)).toBe('Bank\u00a0· 123456789012\u00a0· SBIN0001234');
    expect(paymentLine({ ...STORED, paymentMethod: 'UPI', upiId: 'ravi@okaxis' })).toBe(
      'UPI\u00a0· ravi@okaxis',
    );
    expect(paymentLine({ ...STORED, paymentMethod: 'CASH' })).toBe('Cash');
    expect(paymentLine({ ...STORED, paymentMethod: null })).toBe('Not set yet');
  });

  it('asks for what the chosen way needs', () => {
    expect(paymentProblems(paymentOf(STORED))).toEqual({});
    expect(
      paymentProblems({ method: 'BANK', account: '12', ifsc: 'sbin0001234', upi: '' }),
    ).toEqual({ account: '6 to 18 digits' });
    expect(paymentProblems({ method: 'BANK', account: '', ifsc: 'SBIN1001234', upi: '' })).toEqual({
      account: 'Write the account number',
      ifsc: '11 characters, like ABCD0123456',
    });
    expect(paymentProblems({ method: 'UPI', account: '', ifsc: '', upi: 'ravi' })).toEqual({
      upi: 'It must look like name@bank',
    });
    expect(paymentProblems({ method: 'CASH', account: 'x', ifsc: 'y', upi: 'z' })).toEqual({});
  });

  it('keeps only the chosen way and leaves the rest of the record as stored', () => {
    const body = employeePatchBody(
      STORED,
      paymentPatch({ method: 'UPI', account: '123456789012', ifsc: 'SBIN0001234', upi: ' r@upi ' }),
      true,
    );
    expect(body).toMatchObject({
      paymentMethod: 'UPI',
      bankAccountNumber: null,
      ifsc: null,
      upiId: 'r@upi',
      name: 'Ravi Kumar',
      workStart: '07:00',
      breakMinutes: 30,
      statutory: STORED.statutory,
      userId: 'u9',
      revision: 7,
    });
    expect(
      paymentPatch({ method: 'BANK', account: ' 1234567 ', ifsc: 'sbin0001234', upi: 'x@y' }),
    ).toEqual({
      paymentMethod: 'BANK',
      bankAccountNumber: '1234567',
      ifsc: 'SBIN0001234',
      upiId: null,
    });
  });
});

describe('PF, ESI and tax', () => {
  it('says what is set for the person', () => {
    expect(statutoryLine(STORED.statutory)).toBe('UAN 1001\u00a0· Not in PF');
    expect(statutoryLine(null)).toBe('Shop rules apply');
  });

  it('checks the two numbers, spaces and dashes allowed', () => {
    const values = statutoryOf(STORED);
    expect(values).toMatchObject({ inPf: false, inEsi: true, paysPt: true, uan: '1001' });
    expect(statutoryProblems(values)).toEqual({ uan: 'UAN must have 12 digits' });
    expect(statutoryProblems({ ...values, uan: '1002 0030-0400', esiNumber: '123' })).toEqual({
      esiNumber: 'ESI number must have 10 or 17 digits',
    });
  });

  it('sends the choices and the digits, and nothing else changes', () => {
    const body = employeePatchBody(
      STORED,
      statutoryPatch({
        uan: '1002 0030 0400',
        esiNumber: '',
        inPf: true,
        inEsi: false,
        paysPt: true,
      }),
      true,
    );
    expect(body.statutory).toEqual({
      pfOptOut: false,
      esiOptOut: true,
      ptExempt: false,
      uan: '100200300400',
      esiNumber: null,
    });
    expect(body.paymentMethod).toBe('BANK');
    expect(body.bankAccountNumber).toBe('123456789012');
  });
});

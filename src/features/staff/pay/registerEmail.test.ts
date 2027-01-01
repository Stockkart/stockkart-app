import { describe, expect, it } from 'vitest';

import type { PayrollLine } from '../../../api/contracts';
import { LINE } from '../../../../test-support/staff';
import {
  emailChunks,
  emailRows,
  firstSelection,
  mergeEmailResults,
  paidCount,
  registerFileName,
  registerLine,
  registerPayment,
} from './registerEmail';

const paid: PayrollLine = {
  ...LINE,
  id: 'l2',
  employeeId: 'e2',
  employeeSnapshot: { name: 'Asha', code: 'EMP-005', designation: null },
  paymentStatus: 'PAID',
  paidAt: '2026-12-09',
  paymentMethod: 'UPI',
};

describe('the salary register', () => {
  it("names the file as the server's own", () => {
    expect(registerFileName('2026-11', 'xlsx')).toBe('salary-register-2026-11.xlsx');
    expect(registerFileName('2026-11', 'pdf')).toBe('salary-register-2026-11.pdf');
  });

  it('counts heads, not money', () => {
    expect(paidCount([LINE, paid])).toEqual({ paid: 1, of: 2 });
  });

  it("writes a person's row from the server's figures", () => {
    expect(registerLine(LINE)).toBe(
      'EMP-004\u00a0· Paid days 30\nGross ₹\u00a015,000.00\u00a0· Deductions ₹\u00a01,000.00',
    );
    expect(registerLine({ ...LINE, totalDeductions: 0, dayCounts: null })).toBe(
      'EMP-004\nGross ₹\u00a015,000.00',
    );
  });

  it('says how and when a line was paid', () => {
    expect(registerPayment(paid)).toBe('Paid 9\u00a0Dec\u00a0· UPI');
    expect(registerPayment(LINE)).toBe('Not paid');
    expect(registerPayment({ ...LINE, paymentStatus: 'PAYING' })).toBe('Being paid');
  });
});

describe('payslips by email', () => {
  const people = [
    { id: 'e1', email: 'ravi@shop.in' },
    { id: 'e2', email: ' ' },
  ];

  it('marks who has no email when the people list is known, and unticks them at first', () => {
    const rows = emailRows([LINE, paid], people);
    expect(rows.map((r) => [r.name, r.hasEmail])).toEqual([
      ['Ravi Kumar', true],
      ['Asha', false],
    ]);
    expect(firstSelection(rows)).toEqual(['l1']);
  });

  it('ticks everyone when this login cannot read the people list', () => {
    const rows = emailRows([LINE, paid], null);
    expect(rows.every((r) => r.hasEmail === null)).toBe(true);
    expect(firstSelection(rows)).toEqual(['l1', 'l2']);
    // A person missing from the page of people is not known either.
    expect(emailRows([paid], [{ id: 'e1', email: 'a@b.in' }])[0].hasEmail).toBeNull();
  });

  it('cuts the chosen ids, in list order, into calls of at most 300', () => {
    const rows = emailRows([LINE, paid], null);
    expect(emailChunks(rows, new Set(['l2', 'l1']))).toEqual([['l1', 'l2']]);
    expect(emailChunks(rows, new Set(['l2', 'l1']), 1)).toEqual([['l1'], ['l2']]);
    expect(emailChunks(rows, new Set())).toEqual([]);
  });

  it('puts the answers of several calls together', () => {
    const skipped = { lineId: 'l2', employeeId: 'e2', code: 'EMP-005', name: 'Asha' };
    expect(
      mergeEmailResults([
        { queued: 2, skippedNoEmail: [] },
        { queued: 1, skippedNoEmail: [skipped] },
      ]),
    ).toEqual({ queued: 3, skippedNoEmail: [skipped] });
  });
});

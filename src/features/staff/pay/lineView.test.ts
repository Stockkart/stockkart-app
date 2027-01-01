import { describe, expect, it } from 'vitest';

import type { PayrollLine } from '../../../api/contracts';
import { LINE } from '../../../../test-support/staff';
import {
  dayRows,
  employerRows,
  employmentNotes,
  methodLabel,
  minutesText,
  paymentRows,
  payRateText,
  roundingRows,
  statutoryBasis,
} from './lineView';

/** A line as the server sends it, with the fields the wave 5 type left out. */
function full(extra: Record<string, unknown> = {}): PayrollLine {
  return {
    ...LINE,
    employeeSnapshot: {
      ...LINE.employeeSnapshot,
      joinDate: '2026-11-03',
      exitDate: null,
      payType: 'MONTHLY',
      rateAmount: 15000,
    },
    dayCounts: {
      ...LINE.dayCounts,
      employedDays: 28,
      offDayWorked: 1.5,
      unmarked: 0,
      basisDays: 30,
    },
    overtimeMinutes: 130,
    statutory: {
      pfWages: 15000,
      pfEmployee: 1800,
      pfEmployerPension: 1250,
      pfEmployerFund: 550,
      esiWages: 15000,
      esiEmployee: 113,
      esiEmployer: 488,
      professionalTax: 200,
    },
    netBeforeRounding: 13999.6,
    rounding: 0.4,
    ...extra,
  } as PayrollLine;
}

describe('a salary line on the phone', () => {
  it('says the pay it was worked out from', () => {
    expect(payRateText(full())).toBe('₹\u00a015,000.00 a month');
    expect(
      payRateText(full({ employeeSnapshot: { name: 'A', payType: 'DAILY', rateAmount: 600 } })),
    ).toBe('₹\u00a0600.00 a day');
    expect(
      payRateText(full({ employeeSnapshot: { name: 'A', payType: 'ANNUAL', rateAmount: 240000 } })),
    ).toBe('₹\u00a02,40,000.00 a year');
    expect(payRateText(LINE)).toBeNull();
  });

  it('notes a join or exit only when it is inside the salary month', () => {
    expect(employmentNotes(full())).toEqual(['Joined 3\u00a0Nov']);
    expect(
      employmentNotes(
        full({
          employeeSnapshot: { name: 'A', joinDate: '2025-04-01', exitDate: '2026-11-20' },
        }),
      ),
    ).toEqual(['Left 20\u00a0Nov']);
    expect(employmentNotes(LINE)).toEqual([]);
  });

  it('lists the day counts in reading order, without the empty ones, overtime last', () => {
    expect(dayRows(full()).map((r) => [r.key, r.value])).toEqual([
      ['employedDays', '28'],
      ['present', '25'],
      ['halfDays', '1'],
      ['weekOff', '4'],
      ['offDayWorked', '1.5'],
      ['paidDays', '30'],
      ['basisDays', '30'],
      ['overtime', '2 h 10 min'],
    ]);
    expect(dayRows({ ...LINE, dayCounts: null })).toEqual([]);
  });

  it('writes minutes as hours and minutes', () => {
    expect(minutesText(45)).toBe('45 min');
    expect(minutesText(120)).toBe('2 h');
    expect(minutesText(130)).toBe('2 h 10 min');
  });

  it("lists the employer's PF and ESI and what they were worked out on", () => {
    expect(employerRows(full()).map((r) => [r.label, r.value])).toEqual([
      ['Employer PF: pension (EPS)', '₹\u00a01,250.00'],
      ['Employer PF: to PF account', '₹\u00a0550.00'],
      ['Employer ESI', '₹\u00a0488.00'],
    ]);
    expect(statutoryBasis(full())).toBe(
      'PF worked out on ₹\u00a015,000.00; ESI on ₹\u00a015,000.00.',
    );
    expect(employerRows(LINE)).toEqual([]);
    expect(statutoryBasis(LINE)).toBeNull();
  });

  it('shows how a paid line was paid, and nothing for one that is not', () => {
    expect(paymentRows(LINE)).toEqual([]);
    const paid: PayrollLine = {
      ...LINE,
      paymentStatus: 'PAID',
      paidAt: '2026-12-09',
      paymentMethod: 'UPI',
      paymentReference: ' UTR123 ',
    };
    expect(paymentRows(paid).map((r) => [r.label, r.value])).toEqual([
      ['Paid on', '9\u00a0Dec\u00a02026'],
      ['Paid by', 'UPI'],
      ['Reference', 'UTR123'],
    ]);
    expect(paymentRows({ ...paid, paymentReference: null }).map((r) => r.key)).toEqual([
      'date',
      'method',
    ]);
    expect(methodLabel('BANK')).toBe('Bank');
    expect(methodLabel(null)).toBe('');
  });

  it('shows the rounding only when the server rounded', () => {
    expect(roundingRows(full()).map((r) => [r.label, r.value])).toEqual([
      ['Pay before rounding', '₹\u00a013,999.60'],
      ['Rounding', '₹\u00a00.40'],
    ]);
    expect(roundingRows(LINE)).toEqual([]);
  });
});

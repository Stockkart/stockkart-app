import { describe, expect, it } from 'vitest';

import { FULL } from '../../../../test-support/staff-people-fakes';
import {
  monthNote,
  payChangeBody,
  payChangeProblems,
  payChangeStart,
  payMonthChoices,
  payText,
  revisionsNewestFirst,
  sendsSplit,
  splitLine,
  splitNote,
} from './pay';

const SHOP = { enabled: true, basicPercent: 50, hraPercent: 40, allowances: [] };

describe('pay', () => {
  it('words the pay by its type', () => {
    expect(payText('MONTHLY', 15000)).toBe('₹\u00a015,000.00 a month');
    expect(payText('DAILY', 600)).toBe('₹\u00a0600.00 a day');
    expect(payText('ANNUAL', 360000)).toBe('₹\u00a03,60,000.00 a year');
    expect(payText(null, null)).toBe('Not set yet');
  });

  it('lists the changes newest first and says how each is split', () => {
    const [latest, first] = revisionsNewestFirst(FULL.salaryRevisions);
    expect(latest.effectiveFrom).toBe('2026-04');
    expect(splitLine(latest, true)).toBe('Own split: Basic 40%, HRA 50%, 1 allowance');
    expect(splitLine(first, true)).toBe("Shop's split");
    expect(splitLine(first, false)).toBe('One amount');
    expect(splitLine({ ...latest, payType: 'DAILY' }, true)).toBe('One amount');
    expect(revisionsNewestFirst(null)).toEqual([]);
  });

  it('offers months around this one, never before the join month', () => {
    const months = payMonthChoices('2026-12', '2026-10-15');
    expect(months.map((m) => m.period)).toEqual([
      '2027-03',
      '2027-02',
      '2027-01',
      '2026-12',
      '2026-11',
      '2026-10',
    ]);
    expect(payMonthChoices('2026-12', null)).toHaveLength(16);
  });

  it('starts from this month, the current type and the latest own split', () => {
    const start = payChangeStart('2026-12', 'MONTHLY', FULL.salaryRevisions, SHOP);
    expect(start).toEqual({
      month: '2026-12',
      payType: 'MONTHLY',
      amount: '',
      ownSplit: true,
      basicPercent: '40',
      hraPercent: '50',
      allowances: [{ name: 'Conveyance', amount: '1600' }],
    });
    // nobody's own split: the shop's values wait in the boxes, the choice is the shop's way
    const plain = payChangeStart('2026-12', null, [], SHOP);
    expect(plain).toMatchObject({ ownSplit: false, basicPercent: '50', hraPercent: '40' });
    expect(payChangeStart('2026-12', null, null, null).basicPercent).toBe('50');
  });

  it('checks the amount and the split the way the server does', () => {
    const start = payChangeStart('2026-12', 'MONTHLY', FULL.salaryRevisions, SHOP);
    expect(payChangeProblems(start)).toEqual({ amount: 'More than 0, in rupees and paise' });
    expect(payChangeProblems({ ...start, amount: '15000.505' }).amount).toBeDefined();
    expect(payChangeProblems({ ...start, amount: '20000000' }).amount).toBeDefined();
    expect(payChangeProblems({ ...start, amount: '18000' })).toEqual({});
    expect(payChangeProblems({ ...start, amount: '18000', basicPercent: '0' }).basicPercent).toBe(
      'From 1 to 100',
    );
    expect(
      payChangeProblems({ ...start, amount: '18000', basicPercent: '80', hraPercent: '50' })
        .hraPercent,
    ).toBe('Basic and HRA together cannot be more than the salary');
    const twice = [
      { name: 'Fuel', amount: '500' },
      { name: 'fuel', amount: '300' },
    ];
    expect(payChangeProblems({ ...start, amount: '18000', allowances: twice }).allowances).toBe(
      'Two allowances are called fuel',
    );
    expect(
      payChangeProblems({ ...start, amount: '18000', allowances: [{ name: 'Fuel', amount: '0' }] })
        .allowances,
    ).toBe('Fuel must be more than 0, in rupees and paise');
    // a daily wage or the shop's way: the split boxes are not checked
    expect(
      payChangeProblems({ ...start, amount: '600', payType: 'DAILY', basicPercent: 'x' }),
    ).toEqual({});
  });

  it('sends the own split only for a monthly or yearly pay that asks for it', () => {
    const start = payChangeStart('2026-12', 'MONTHLY', FULL.salaryRevisions, SHOP);
    expect(payChangeBody({ ...start, amount: '18000.50' })).toEqual({
      effectiveFrom: '2026-12',
      payType: 'MONTHLY',
      amount: 18000.5,
      structure: {
        basicPercent: 40,
        hraPercent: 50,
        allowances: [{ name: 'Conveyance', amount: 1600 }],
      },
    });
    expect(payChangeBody({ ...start, amount: '600', payType: 'DAILY' }).structure).toBeNull();
    expect(payChangeBody({ ...start, amount: '18000', ownSplit: false }).structure).toBeNull();
    expect(sendsSplit({ ...start, payType: 'ANNUAL' })).toBe(true);
  });

  it('says what the month and the split mean', () => {
    expect(monthNote('2026-04', FULL.salaryRevisions)).toBe(
      'This replaces the pay already set from Apr\u00a02026.',
    );
    expect(monthNote('2026-12', FULL.salaryRevisions)).toBe(
      'Months before Dec\u00a02026 keep the old pay.',
    );
    const start = payChangeStart('2026-12', 'MONTHLY', [], SHOP);
    expect(splitNote(start, SHOP)).toContain("shop's Basic");
    expect(splitNote(start, null)).toBe('The shop pays salaries as one amount.');
    expect(splitNote({ ...start, payType: 'DAILY' }, SHOP)).toBe(
      'A daily wage is paid as one amount.',
    );
  });
});

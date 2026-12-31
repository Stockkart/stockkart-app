import { describe, expect, it } from 'vitest';

import type { TrialBalance, TrialBalanceRow } from '../../api/contracts';
import {
  accountGroups,
  balanceText,
  journalItem,
  keyBalances,
  ledgerItem,
  lineAmount,
  sourceLabel,
} from './booksView';

function row(over: Partial<TrialBalanceRow>): TrialBalanceRow {
  return {
    accountId: 'a',
    accountCode: '1100',
    accountName: 'Cash in Hand',
    accountType: 'ASSET',
    normalBalance: 'DEBIT',
    debitTurnover: 0,
    creditTurnover: 0,
    debitBalance: 0,
    creditBalance: 0,
    ...over,
  };
}

const TB: TrialBalance = {
  asOf: '2026-12-31',
  totalDebit: 6414,
  totalCredit: 6414,
  rows: [
    row({ accountId: 'cash', debitTurnover: 3009, debitBalance: 3009 }),
    row({ accountId: 'gw', accountCode: '1120', accountName: 'Card clearing' }),
    row({
      accountId: 'sales',
      accountCode: '4100',
      accountName: 'Sales',
      accountType: 'REVENUE',
      normalBalance: 'CREDIT',
      creditTurnover: 5000,
      creditBalance: 5000,
    }),
    row({
      accountId: 'pay',
      accountCode: '2100',
      accountName: 'Sundry Creditors',
      accountType: 'LIABILITY',
      normalBalance: 'CREDIT',
      debitTurnover: 10,
      creditTurnover: 10,
    }),
  ],
};

describe('booksView', () => {
  it('a balance is the side the server filled, never a subtraction', () => {
    expect(balanceText({ debitBalance: 3009, creditBalance: 0 })).toBe('₹\u00a03,009.00 Dr');
    expect(balanceText({ debitBalance: 0, creditBalance: 12 })).toBe('₹\u00a012.00 Cr');
    expect(balanceText({ debitBalance: 0, creditBalance: 0 })).toBe('₹\u00a00.00');
  });

  it('the overview finds its five accounts by code', () => {
    const keys = keyBalances(TB);
    expect(keys.map((k) => [k.code, k.text])).toEqual([
      ['1100', '₹\u00a03,009.00 Dr'],
      ['1110', '₹\u00a00.00'],
      ['1300', '₹\u00a00.00'],
      ['1200', '₹\u00a00.00'],
      ['2100', '₹\u00a00.00'],
    ]);
    expect(keys[1].row).toBeNull();
  });

  it('groups accounts by type: balances for the trial balance, activity for the ledger', () => {
    expect(accountGroups(TB, true).map((g) => [g.label, g.rows.map((r) => r.accountCode)])).toEqual(
      [
        ['Assets', ['1100']],
        ['Income', ['4100']],
      ],
    );
    expect(accountGroups(TB, false).map((g) => g.label)).toEqual([
      'Assets',
      'Liabilities',
      'Income',
    ]);
  });

  it('entries, lines and ledger rows read server fields', () => {
    expect(sourceLabel('SALE')).toBe('Sales');
    expect(sourceLabel('NEW_THING')).toBe('NEW_THING');
    expect(lineAmount({ debit: 140, credit: 0 })).toBe('₹\u00a0140.00 Dr');
    expect(lineAmount({ debit: 0, credit: 118.64 })).toBe('₹\u00a0118.64 Cr');
    expect(
      journalItem({
        id: 'j1',
        entryNo: 'JE-000039',
        txnDate: '2026-12-31',
        postedAt: '2026-12-31T10:26:02Z',
        sourceType: 'SALE',
        status: 'REVERSED',
        narration: 'Sale · INV-00039',
        lines: [],
        totalDebit: 258,
        totalCredit: 258,
      }),
    ).toMatchObject({
      title: 'Sale · INV-00039',
      line: 'JE-000039 · Sales · 31\u00a0Dec\u00a02026',
      value: '₹\u00a0258.00',
      flag: 'Reversed',
    });
    expect(
      ledgerItem({
        id: 'l1',
        journalEntryId: 'j1',
        journalEntryNo: 'JE-000039',
        sourceType: 'SALE',
        txnDate: '2026-12-31',
        postedAt: '2026-12-31T10:26:02Z',
        debit: 139,
        credit: 0,
        balanceAfter: 3009,
      }),
    ).toMatchObject({ value: '₹\u00a0139.00 Dr', detail: 'Balance after: ₹\u00a03,009.00' });
  });
});

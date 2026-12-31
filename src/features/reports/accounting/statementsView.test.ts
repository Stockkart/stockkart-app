import { describe, expect, it } from 'vitest';

import type { BalanceSheet, PartySummaries, ProfitAndLoss } from '../../../api/reportsContracts';
import {
  balanceSheetFigures,
  expenseBars,
  fundingSlices,
  imbalanceText,
  partiesFigures,
  partyBalanceText,
  partyItem,
  partyRows,
  profitLossBars,
  profitLossFigures,
  statementFigures,
  statementItems,
  statementRowItem,
} from './statementsView';

const line = (
  id: string,
  name: string,
  amount: number,
  type: 'REVENUE' | 'EXPENSE' = 'EXPENSE',
) => ({
  accountId: id,
  accountCode: id,
  accountName: name,
  accountType: type,
  amount,
});

const PL: ProfitAndLoss = {
  from: '2026-12-01',
  to: '2026-12-31',
  revenueLines: [
    line('4100', 'Sales', 6122.3, 'REVENUE'),
    line('4200', 'Other income', 0, 'REVENUE'),
  ],
  expenseLines: [line('5100', 'Cost of goods sold', 5200), line('5900', 'Other expenses', 300)],
  totalRevenue: 6122.3,
  totalExpense: 5500,
  netProfit: 622.3,
};

describe('profit & loss', () => {
  it('shows the server totals and net profit; a loss is named a loss', () => {
    expect(profitLossFigures(PL).map((f) => [f.label, f.value])).toEqual([
      ['Income', '₹\u00a06,122.30'],
      ['Expenses', '₹\u00a05,500.00'],
      ['Net profit', '₹\u00a0622.30'],
    ]);
    expect(profitLossFigures({ ...PL, netProfit: -40 })[2]).toMatchObject({
      label: 'Net loss',
      value: '₹\u00a040.00',
    });
  });

  it('lines with no amount are left out; the charts place server amounts', () => {
    expect(statementItems(PL.revenueLines).map((i) => [i.title, i.value])).toEqual([
      ['Sales', '₹\u00a06,122.30'],
    ]);
    expect(statementItems(null)).toEqual([]);
    expect(profitLossBars(PL).map((r) => [r.label, r.value])).toEqual([
      ['Income', 6122.3],
      ['Expenses', 5500],
    ]);
    expect(expenseBars(PL).map((r) => [r.label, r.text])).toEqual([
      ['Cost of goods sold', '₹\u00a05,200.00'],
      ['Other expenses', '₹\u00a0300.00'],
    ]);
  });
});

const BS: BalanceSheet = {
  asOf: '2026-12-31',
  assets: [],
  liabilities: [],
  equity: [],
  totalAssets: 30000,
  totalLiabilities: 12000,
  totalEquity: 17377.7,
  totalLiabilitiesAndEquity: 29377.7,
  imbalance: 622.3,
};

describe('balance sheet', () => {
  it('shows the four server totals and the server difference, when there is one', () => {
    expect(balanceSheetFigures(BS).map((f) => f.value)).toEqual([
      '₹\u00a030,000.00',
      '₹\u00a012,000.00',
      '₹\u00a017,377.70',
      '₹\u00a029,377.70',
    ]);
    expect(imbalanceText(BS)).toContain('₹\u00a0622.30');
    expect(imbalanceText({ ...BS, imbalance: 0 })).toBeNull();
    expect(fundingSlices(BS).map((s) => [s.key, s.value])).toEqual([
      ['liabilities', 12000],
      ['equity', 17377.7],
    ]);
  });
});

const PARTIES: PartySummaries = {
  partyType: 'VENDOR',
  asOf: '2026-12-31',
  totalDebit: 500,
  totalCredit: 4500,
  totalBalance: 4000,
  parties: [
    {
      partyType: 'VENDOR',
      partyRefId: 'v1',
      partyDisplayName: 'Asha Agencies',
      debitTurnover: 500,
      creditTurnover: 1500,
      balance: 1000,
      lastTxnDate: '2026-12-20',
      txnCount: 3,
    },
    {
      partyType: 'VENDOR',
      partyRefId: 'v2',
      partyDisplayName: 'Gupta Traders',
      debitTurnover: 0,
      creditTurnover: 3000,
      balance: 3000,
      lastTxnDate: null,
      txnCount: 1,
    },
  ],
};

describe('parties', () => {
  it('says which way a balance goes', () => {
    expect(partyBalanceText('CUSTOMER', 407)).toBe('₹\u00a0407.00 owed to you');
    expect(partyBalanceText('CUSTOMER', -50)).toBe('₹\u00a050.00 advance');
    expect(partyBalanceText('VENDOR', 1000)).toBe('₹\u00a01,000.00 you owe');
    expect(partyBalanceText('VENDOR', -20)).toBe('₹\u00a020.00 paid ahead');
    expect(partyBalanceText('VENDOR', 0)).toBe('₹\u00a00.00');
  });

  it('lists the largest balance first and searches by name', () => {
    expect(partiesFigures(PARTIES)[0]).toMatchObject({
      label: 'You owe vendors',
      value: '₹\u00a04,000.00',
    });
    expect(partyRows(PARTIES, '').map((p) => p.partyRefId)).toEqual(['v2', 'v1']);
    expect(partyRows(PARTIES, 'asha').map((p) => p.partyRefId)).toEqual(['v1']);
    expect(partyItem(PARTIES.parties[0])).toMatchObject({
      title: 'Asha Agencies',
      line: '3 entries\u00a0· last on 20\u00a0Dec\u00a02026',
      value: '₹\u00a01,000.00 you owe',
    });
    expect(partyItem(PARTIES.parties[1]).line).toBe('1 entry');
  });

  it('a statement shows the server opening, closing and running balance', () => {
    const statement = {
      partyType: 'CUSTOMER' as const,
      partyRefId: 'c1',
      openingBalance: 0,
      closingBalance: 407,
      entries: [],
      page: 0,
      size: 50,
      totalItems: 0,
      totalPages: 0,
    };
    expect(statementFigures(statement).map((f) => f.value)).toEqual([
      '₹\u00a0407.00 owed to you',
      '₹\u00a00.00',
    ]);
    expect(
      statementRowItem('CUSTOMER', {
        id: 'r1',
        journalEntryId: 'j1',
        journalEntryNo: 'JE-000039',
        sourceType: 'SALE',
        txnDate: '2026-12-31',
        accountName: 'Sundry Debtors',
        debit: 140,
        credit: 0,
        balanceAfter: 407,
        narration: 'Sale · INV-00039',
      }),
    ).toMatchObject({
      title: 'Sale · INV-00039',
      line: '31\u00a0Dec\u00a02026\u00a0· Sundry Debtors\u00a0· JE-000039',
      value: '₹\u00a0140.00 Dr',
      valueLine: '₹\u00a0407.00 owed to you',
    });
  });
});

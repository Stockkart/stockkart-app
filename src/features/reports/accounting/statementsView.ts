/**
 * Profit & loss, Balance sheet and the party lists as the phone draws them (the web's
 * `ProfitAndLossPage`, `BalanceSheetPage`, `PartiesPage`, `PartyStatementPage`). Every amount is
 * a server field: the section totals, net profit, the balance-sheet difference and each party's
 * balance are the server's own.
 *
 * Two things the server does that the screens say out loud:
 * - A balance-sheet line is the size of the balance (`abs()`), so an overdrawn account still
 *   reads as a positive amount.
 * - Profit not yet closed into equity is not a line of its own: it shows as the difference
 *   between assets and liabilities + equity (`imbalance`).
 *
 * Pure: no Expo or React Native import.
 */
import type {
  BalanceSheet,
  FinancialLine,
  PartyStatement,
  PartyStatementRow,
  PartySummaries,
  PartySummaryRow,
  PartyType,
  ProfitAndLoss,
} from '../../../api/reportsContracts';
import { t, type StringId } from '../../../i18n';
import { count, rupees } from '../../../lib/money';
import { dotJoin, nb } from '../../../lib/text';
import { shortDate } from '../../products/productView';
import { lineAmount, sourceLabel } from '../booksView';
import type { RankRow, Slice } from '../charts/Charts';
import { num } from '../charts/chartMath';
import type { Figure, ReportItem } from '../reportView';

function fig(key: string, label: StringId, value: string, line?: string): Figure {
  return { key, label: t(label), value, ...(line ? { line } : {}) };
}

/** A statement line; lines with no amount are left out (the web hides them too). */
export function statementItems(lines: readonly FinancialLine[] | null | undefined): ReportItem[] {
  return (lines ?? [])
    .filter((line) => num(line.amount) !== 0)
    .map((line) => ({
      key: line.accountId,
      title: line.accountName,
      value: rupees(line.amount),
    }));
}

export function profitLossFigures(pl: ProfitAndLoss): Figure[] {
  return [
    fig('income', 'books.income', rupees(pl.totalRevenue)),
    fig('expenses', 'books.expenses', rupees(pl.totalExpense)),
    fig(
      'net',
      pl.netProfit < 0 ? 'books.netLoss' : 'books.netProfit',
      rupees(Math.abs(pl.netProfit)),
      t('books.netLine'),
    ),
  ];
}

/** Income against expenses, the server's two totals, as bars. */
export function profitLossBars(pl: ProfitAndLoss): RankRow[] {
  return [
    {
      key: 'income',
      label: t('books.income'),
      value: num(pl.totalRevenue),
      text: rupees(pl.totalRevenue),
    },
    {
      key: 'expenses',
      label: t('books.expenses'),
      value: num(pl.totalExpense),
      text: rupees(pl.totalExpense),
    },
  ];
}

/** The largest expense accounts first, as bars. */
export function expenseBars(pl: ProfitAndLoss, most = 8): RankRow[] {
  return (pl.expenseLines ?? [])
    .filter((line) => num(line.amount) > 0)
    .map((line, i) => ({ line, i }))
    .sort((a, b) => num(b.line.amount) - num(a.line.amount) || a.i - b.i)
    .slice(0, most)
    .map(({ line }) => ({
      key: line.accountId,
      label: line.accountName,
      value: num(line.amount),
      text: rupees(line.amount),
    }));
}

export function balanceSheetFigures(bs: BalanceSheet): Figure[] {
  return [
    fig('assets', 'books.assets', rupees(bs.totalAssets)),
    fig('liabilities', 'books.liabilities', rupees(bs.totalLiabilities)),
    fig('equity', 'books.equity', rupees(bs.totalEquity)),
    fig('both', 'books.liabilitiesAndEquity', rupees(bs.totalLiabilitiesAndEquity)),
  ];
}

/** What the shop owns is funded by what it owes and the owner's share: the server's two totals. */
export function fundingSlices(bs: BalanceSheet): Slice[] {
  return [
    {
      key: 'liabilities',
      label: t('books.liabilities'),
      value: num(bs.totalLiabilities),
      text: rupees(bs.totalLiabilities),
    },
    {
      key: 'equity',
      label: t('books.equity'),
      value: num(bs.totalEquity),
      text: rupees(bs.totalEquity),
    },
  ];
}

/** The server's difference between the two sides, when there is one. */
export function imbalanceText(bs: BalanceSheet): string | null {
  return num(bs.imbalance) === 0
    ? null
    : t('books.imbalance', { amount: rupees(Math.abs(bs.imbalance)) });
}

// --- parties -------------------------------------------------------------------------------------

export const PARTY_TITLE: Record<PartyType, StringId> = {
  CUSTOMER: 'books.partyCustomers',
  VENDOR: 'books.partyVendors',
};

/** A balance with its direction in words: above 0 a customer owes the shop / the shop owes a vendor. */
export function partyBalanceText(type: PartyType, balance: number): string {
  const amount = rupees(Math.abs(balance));
  if (num(balance) === 0) return rupees(0);
  if (type === 'CUSTOMER') {
    return balance > 0
      ? t('books.customerOwes', { amount })
      : t('books.customerAdvance', { amount });
  }
  return balance > 0 ? t('books.youOwe', { amount }) : t('books.vendorAdvance', { amount });
}

export function partiesFigures(s: PartySummaries): Figure[] {
  return [
    fig(
      'balance',
      s.partyType === 'CUSTOMER' ? 'books.customersOwe' : 'books.youOweVendors',
      rupees(s.totalBalance),
      t('books.partyAsOf', { day: shortDate(s.asOf) }),
    ),
    fig('debit', 'books.totalDr', rupees(s.totalDebit)),
    fig('credit', 'books.totalCr', rupees(s.totalCredit)),
  ];
}

export function partyName(row: Pick<PartySummaryRow, 'partyDisplayName'>): string {
  return row.partyDisplayName?.trim() || t('common.unnamed');
}

/** Parties whose name has the search text; the largest balance first (the server's order kept on ties). */
export function partyRows(s: PartySummaries, search: string): PartySummaryRow[] {
  const q = search.trim().toLowerCase();
  return (s.parties ?? [])
    .filter((p) => q === '' || partyName(p).toLowerCase().includes(q))
    .map((p, i) => ({ p, i }))
    .sort((a, b) => Math.abs(num(b.p.balance)) - Math.abs(num(a.p.balance)) || a.i - b.i)
    .map(({ p }) => p);
}

export function partyItem(row: PartySummaryRow): ReportItem {
  return {
    key: row.partyRefId,
    title: partyName(row),
    line: dotJoin(
      t('books.partyEntries', { count: count(row.txnCount) }),
      row.lastTxnDate ? t('books.partyLast', { day: nb(shortDate(row.lastTxnDate)) }) : null,
    ),
    value: partyBalanceText(row.partyType, row.balance),
  };
}

export function statementFigures(st: PartyStatement): Figure[] {
  return [
    fig('closing', 'books.closingBalance', partyBalanceText(st.partyType, st.closingBalance)),
    fig('opening', 'books.openingBalance', partyBalanceText(st.partyType, st.openingBalance)),
  ];
}

export function statementRowItem(type: PartyType, row: PartyStatementRow): ReportItem {
  return {
    key: row.id,
    title: row.narration?.trim() || sourceLabel(row.sourceType),
    line: dotJoin(nb(shortDate(row.txnDate)), row.accountName, row.journalEntryNo),
    value: lineAmount(row),
    valueLine: partyBalanceText(type, row.balanceAfter),
  };
}

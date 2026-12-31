/**
 * Accounting on the phone, read-only (the web's Accounting overview, Journal, Ledger and Trial
 * balance, `core/accounting`). Every amount is a server field:
 *
 * - An account's balance is the trial-balance row's `debitBalance` or `creditBalance` (the server
 *   fills at most one of them), shown with Dr / Cr. The web subtracts the two; the phone does not.
 * - Trial-balance groups are headings only: the server has no group subtotal, so none is shown.
 * - A ledger row's `balanceAfter` is the account's all-time balance right after that row, not a
 *   balance of the chosen dates.
 *
 * Pure: no Expo or React Native import.
 */
import type {
  AccountType,
  JournalEntry,
  JournalLine,
  JournalSource,
  LedgerRow,
  TrialBalance,
  TrialBalanceRow,
} from '../../api/contracts';
import { t, type StringId } from '../../i18n';
import { rupees } from '../../lib/money';
import { shortDate } from '../products/productView';
import type { ReportItem } from './reportView';

/** `₹ 3,009.00 Dr` from the side the server filled; `₹ 0.00` when neither. */
export function balanceText(row: Pick<TrialBalanceRow, 'debitBalance' | 'creditBalance'>): string {
  if (row.debitBalance > 0) return t('books.dr', { amount: rupees(row.debitBalance) });
  if (row.creditBalance > 0) return t('books.cr', { amount: rupees(row.creditBalance) });
  return rupees(0);
}

/** The Overview's five accounts (system codes, `SystemAccountCode`). */
export const KEY_ACCOUNTS: ReadonlyArray<{ code: string; label: StringId }> = [
  { code: '1100', label: 'books.cash' },
  { code: '1110', label: 'books.bank' },
  { code: '1300', label: 'books.stock' },
  { code: '1200', label: 'books.customersOwe' },
  { code: '2100', label: 'books.youOweVendors' },
];

export interface KeyBalance {
  code: string;
  label: string;
  row: TrialBalanceRow | null;
  text: string;
}

export function keyBalances(tb: TrialBalance): KeyBalance[] {
  return KEY_ACCOUNTS.map(({ code, label }) => {
    const row = tb.rows.find((r) => r.accountCode === code) ?? null;
    return { code, label: t(label), row, text: row ? balanceText(row) : rupees(0) };
  });
}

const SOURCE_LABEL: Record<JournalSource, StringId> = {
  OPENING_BALANCE: 'books.srcOpening',
  VENDOR_PURCHASE_INVOICE: 'books.srcPurchase',
  VENDOR_PURCHASE_RETURN: 'books.srcVendorReturn',
  SALE: 'books.srcSale',
  SALES_RETURN: 'books.srcSaleReturn',
  CUSTOMER_SETTLEMENT: 'books.srcMoneyIn',
  VENDOR_PAYMENT: 'books.srcMoneyOut',
  VENDOR_CREDIT_CHARGE: 'books.srcVendorCharge',
  CUSTOMER_CREDIT_CHARGE: 'books.srcCustomerCharge',
  PAYROLL_RUN: 'books.srcPayroll',
  STAFF_ADVANCE: 'books.srcAdvance',
  SALARY_PAYMENT: 'books.srcSalary',
  INVENTORY_CORRECTION: 'books.srcCorrection',
  MANUAL: 'books.srcManual',
  REVERSAL: 'books.srcReversal',
};

/** An unknown source (a new one on the server) reads as written. */
export function sourceLabel(source: string): string {
  const id = SOURCE_LABEL[source as JournalSource];
  return id ? t(id) : source;
}

export type JournalFilter = 'ALL' | JournalSource;

/** The Entries chips. A source filter cannot be combined with dates on the server. */
export const JOURNAL_FILTERS: ReadonlyArray<{ value: JournalFilter; label: StringId }> = [
  { value: 'ALL', label: 'books.filterAll' },
  { value: 'SALE', label: 'books.srcSale' },
  { value: 'VENDOR_PURCHASE_INVOICE', label: 'books.srcPurchase' },
  { value: 'CUSTOMER_SETTLEMENT', label: 'books.srcMoneyIn' },
  { value: 'VENDOR_PAYMENT', label: 'books.srcMoneyOut' },
  { value: 'MANUAL', label: 'books.srcManual' },
  { value: 'REVERSAL', label: 'books.srcReversal' },
];

export function journalItem(entry: JournalEntry): ReportItem {
  return {
    key: entry.id,
    title: entry.narration?.trim() || sourceLabel(entry.sourceType),
    line: [entry.entryNo, sourceLabel(entry.sourceType), shortDate(entry.txnDate)].join(' · '),
    value: rupees(entry.totalDebit),
    ...(entry.status === 'REVERSED' ? { flag: t('books.reversed') } : {}),
  };
}

/** `Dr ₹ 140.00` or `Cr ₹ 118.64` for a journal line. */
export function lineAmount(line: Pick<JournalLine, 'debit' | 'credit'>): string {
  if (line.debit > 0) return t('books.dr', { amount: rupees(line.debit) });
  return t('books.cr', { amount: rupees(line.credit) });
}

export function ledgerItem(row: LedgerRow): ReportItem {
  return {
    key: row.id,
    title: row.narration?.trim() || sourceLabel(row.sourceType),
    line: [shortDate(row.txnDate), row.journalEntryNo, row.partyDisplayName]
      .filter(Boolean)
      .join(' · '),
    detail: t('books.balanceAfter', { amount: rupees(row.balanceAfter) }),
    value: lineAmount(row),
  };
}

const TYPE_ORDER: ReadonlyArray<{ type: AccountType; label: StringId }> = [
  { type: 'ASSET', label: 'books.assets' },
  { type: 'LIABILITY', label: 'books.liabilities' },
  { type: 'EQUITY', label: 'books.equity' },
  { type: 'REVENUE', label: 'books.income' },
  { type: 'EXPENSE', label: 'books.expenses' },
];

export interface AccountGroup {
  type: AccountType;
  label: string;
  rows: TrialBalanceRow[];
}

function hasBalance(row: TrialBalanceRow): boolean {
  return row.debitBalance > 0 || row.creditBalance > 0;
}

function hasActivity(row: TrialBalanceRow): boolean {
  return row.debitTurnover > 0 || row.creditTurnover > 0;
}

/**
 * Accounts by type in the web's order, each in the server's (code) order. `onlyBalances` keeps
 * accounts with a balance (trial balance); otherwise accounts with any entry (ledger list).
 */
export function accountGroups(tb: TrialBalance, onlyBalances: boolean): AccountGroup[] {
  const keep = onlyBalances ? hasBalance : hasActivity;
  return TYPE_ORDER.map(({ type, label }) => ({
    type,
    label: t(label),
    rows: tb.rows.filter((r) => r.accountType === type && keep(r)),
  })).filter((g) => g.rows.length > 0);
}

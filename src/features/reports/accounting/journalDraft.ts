/**
 * A manual journal entry as the phone builds it (the web's `journal/new` and opening balances;
 * `core/accounting/src/model/journalTemplates.ts`, `journalEntryFormUtils.ts`).
 *
 * The usual entries have two sides and one amount: "money goes into" one account and "comes out
 * of" another. A template names the two accounts in plain words; the user types the amount once,
 * so the two sides cannot differ. "Something else" and opening balances take any number of lines,
 * each on one side; the phone then says whether the two sides add up to the same.
 *
 * That check is a plain comparison of what was typed, in whole paise so no fraction is lost. It
 * is not a bill computation, and the server checks again (exact, 4 decimals): its refusal is
 * shown word for word.
 *
 * Server rules this mirrors (`AccountingPostingService`): at least two lines with an amount, one
 * side per line, amounts not negative. The web also asks for a customer on Sundry Debtors (1200)
 * and a vendor on Sundry Creditors (2100) lines; the server does not check, so the phone asks too.
 *
 * Pure: no Expo or React Native import.
 */
import type { AccountType } from '../../../api/contracts';
import type {
  AccountFull,
  JournalEntryRequest,
  JournalLineRequest,
  PartyType,
} from '../../../api/reportsContracts';
import type { StringId } from '../../../i18n';

/** System account codes (`SystemAccountCode` on the server). */
export const CODES = {
  CASH: '1100',
  BANK: '1110',
  DEBTORS: '1200',
  CREDITORS: '2100',
  SALES: '4100',
  OTHER_EXPENSES: '5900',
} as const;

export type TemplateId =
  | 'CASH_TO_BANK'
  | 'BANK_TO_CASH'
  | 'EXPENSE_CASH'
  | 'EXPENSE_BANK'
  | 'OTHER_INCOME_BANK'
  | 'CUSTOMER_RECEIPT'
  | 'VENDOR_PAYMENT'
  | 'BLANK';

export interface Template {
  id: TemplateId;
  label: StringId;
  line: StringId;
  /** The note the entry starts with (the web's narration). */
  narration: StringId | null;
  /** Debit side: where the money goes. Empty = the user picks. */
  into: string;
  /** Credit side: where it comes from. */
  outOf: string;
}

/** The web's quick templates, in its order, in plain words. */
export const TEMPLATES: readonly Template[] = [
  {
    id: 'CASH_TO_BANK',
    label: 'journal.tplCashToBank',
    line: 'journal.tplCashToBankLine',
    narration: 'journal.noteCashToBank',
    into: CODES.BANK,
    outOf: CODES.CASH,
  },
  {
    id: 'BANK_TO_CASH',
    label: 'journal.tplBankToCash',
    line: 'journal.tplBankToCashLine',
    narration: 'journal.noteBankToCash',
    into: CODES.CASH,
    outOf: CODES.BANK,
  },
  {
    id: 'EXPENSE_CASH',
    label: 'journal.tplExpenseCash',
    line: 'journal.tplExpenseCashLine',
    narration: 'journal.noteExpenseCash',
    into: CODES.OTHER_EXPENSES,
    outOf: CODES.CASH,
  },
  {
    id: 'EXPENSE_BANK',
    label: 'journal.tplExpenseBank',
    line: 'journal.tplExpenseBankLine',
    narration: 'journal.noteExpenseBank',
    into: CODES.OTHER_EXPENSES,
    outOf: CODES.BANK,
  },
  {
    id: 'OTHER_INCOME_BANK',
    label: 'journal.tplIncomeBank',
    line: 'journal.tplIncomeBankLine',
    narration: 'journal.noteIncomeBank',
    into: CODES.BANK,
    outOf: CODES.SALES,
  },
  {
    id: 'CUSTOMER_RECEIPT',
    label: 'journal.tplCustomerPaid',
    line: 'journal.tplCustomerPaidLine',
    narration: 'journal.noteCustomerPaid',
    into: CODES.CASH,
    outOf: CODES.DEBTORS,
  },
  {
    id: 'VENDOR_PAYMENT',
    label: 'journal.tplVendorPaid',
    line: 'journal.tplVendorPaidLine',
    narration: 'journal.noteVendorPaid',
    into: CODES.CREDITORS,
    outOf: CODES.BANK,
  },
  {
    id: 'BLANK',
    label: 'journal.tplBlank',
    line: 'journal.tplBlankLine',
    narration: null,
    into: '',
    outOf: '',
  },
];

export function templateOf(id: string | undefined): Template | null {
  return TEMPLATES.find((tpl) => tpl.id === id) ?? null;
}

export type Side = 'debit' | 'credit';

export interface DraftParty {
  type: PartyType;
  id: string;
  name: string;
}

/** One line as typed. */
export interface DraftLine {
  key: string;
  accountCode: string;
  side: Side;
  amount: string;
  party: DraftParty | null;
  memo: string;
}

let lineSeq = 0;

export function newLine(side: Side, accountCode = ''): DraftLine {
  lineSeq += 1;
  return { key: `l${lineSeq}`, accountCode, side, amount: '', party: null, memo: '' };
}

/** A template's two lines: the debit side first, as the web lists them. */
export function linesOf(template: Template): DraftLine[] {
  return [newLine('debit', template.into), newLine('credit', template.outOf)];
}

/** Which party a line on this account names, if any. */
export function partyTypeFor(accountCode: string): PartyType | null {
  if (accountCode === CODES.DEBTORS) return 'CUSTOMER';
  if (accountCode === CODES.CREDITORS) return 'VENDOR';
  return null;
}

/**
 * An amount as whole paise: digits with up to two decimals, above 0. null for anything else
 * (empty, text, a third decimal, more than 12 digits).
 */
export function paiseOf(text: string): number | null {
  const trimmed = text.trim().replace(/,/g, '');
  const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(trimmed);
  if (!match) return null;
  const paise = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return paise > 0 ? paise : null;
}

/** Whole paise as the number the API takes (`1050` → `10.5`). */
export function amountOf(paise: number): number {
  return paise / 100;
}

export interface SideTotals {
  /** What was typed on each side, in paise; lines without a readable amount count as nothing. */
  debit: number;
  credit: number;
  /** Both sides have something and are the same. */
  equal: boolean;
}

/** The two sides of what was typed, compared. */
export function sideTotals(lines: readonly DraftLine[]): SideTotals {
  let debit = 0;
  let credit = 0;
  for (const line of lines) {
    const paise = paiseOf(line.amount);
    if (paise === null) continue;
    if (line.side === 'debit') debit += paise;
    else credit += paise;
  }
  return { debit, credit, equal: debit > 0 && debit === credit };
}

export type LineProblem = 'account' | 'amount' | 'party';

export interface DraftProblems {
  /** Per line key: the first thing wrong with it. */
  lines: Record<string, LineProblem>;
  /** Fewer than two lines carry an amount. */
  tooFew: boolean;
  /** The two sides differ. */
  unequal: boolean;
}

/** A line the user has not touched: no account, no amount. It is left out, not an error. */
function untouched(line: DraftLine): boolean {
  return line.accountCode === '' && line.amount.trim() === '';
}

export function draftProblems(lines: readonly DraftLine[]): DraftProblems {
  const problems: Record<string, LineProblem> = {};
  let effective = 0;
  for (const line of lines) {
    if (untouched(line)) continue;
    if (!line.accountCode) problems[line.key] = 'account';
    else if (paiseOf(line.amount) === null) problems[line.key] = 'amount';
    else if (partyTypeFor(line.accountCode) && !line.party) problems[line.key] = 'party';
    if (paiseOf(line.amount) !== null) effective += 1;
  }
  return {
    lines: problems,
    tooFew: effective < 2,
    unequal: !sideTotals(lines).equal,
  };
}

export function hasProblems(p: DraftProblems): boolean {
  return p.tooFew || p.unequal || Object.keys(p.lines).length > 0;
}

/** The request for a draft with no problems: one side per line, untouched lines left out. */
export function requestOf(
  day: string,
  narration: string,
  lines: readonly DraftLine[],
): JournalEntryRequest {
  const sent: JournalLineRequest[] = [];
  for (const line of lines) {
    const paise = paiseOf(line.amount);
    if (untouched(line) || paise === null) continue;
    const party = partyTypeFor(line.accountCode) ? line.party : null;
    const memo = line.memo.trim().slice(0, 280);
    sent.push({
      accountCode: line.accountCode,
      [line.side]: amountOf(paise),
      ...(party
        ? { partyType: party.type, partyRefId: party.id, partyDisplayName: party.name }
        : {}),
      ...(memo ? { memo } : {}),
    });
  }
  const note = narration.trim().slice(0, 500);
  return { txnDate: day, ...(note ? { narration: note } : {}), lines: sent };
}

/** The simple form: one amount, "goes into" and "comes out of". */
export function twoSided(
  lines: readonly DraftLine[],
): { into: DraftLine; outOf: DraftLine } | null {
  if (lines.length !== 2) return null;
  const into = lines.find((l) => l.side === 'debit');
  const outOf = lines.find((l) => l.side === 'credit');
  return into && outOf ? { into, outOf } : null;
}

/** Sets the one amount on both lines of the simple form. */
export function withAmount(lines: readonly DraftLine[], amount: string): DraftLine[] {
  return lines.map((line) => ({ ...line, amount }));
}

// --- accounts ------------------------------------------------------------------------------------

export const TYPE_ORDER: readonly AccountType[] = [
  'ASSET',
  'LIABILITY',
  'EQUITY',
  'REVENUE',
  'EXPENSE',
];

export const TYPE_LABEL: Record<AccountType, StringId> = {
  ASSET: 'books.assets',
  LIABILITY: 'books.liabilities',
  EQUITY: 'books.equity',
  REVENUE: 'books.income',
  EXPENSE: 'books.expenses',
};

/** Accounts an entry may use: active ones (the web's picker), sorted by code. */
export function pickable(accounts: readonly AccountFull[]): AccountFull[] {
  return accounts.filter((a) => a.active).sort((a, b) => a.code.localeCompare(b.code));
}

/** "Cash in hand" for a code, or the code when the chart does not have it. */
export function accountName(accounts: readonly AccountFull[], code: string): string {
  return accounts.find((a) => a.code === code)?.name ?? code;
}

export interface AccountSection {
  type: AccountType;
  accounts: AccountFull[];
}

/** The chart grouped by type in the usual order; a search matches the name or the code. */
export function accountSections(
  accounts: readonly AccountFull[],
  search: string,
  options: { activeOnly?: boolean } = {},
): AccountSection[] {
  const q = search.trim().toLowerCase();
  const kept = accounts.filter(
    (a) =>
      (!options.activeOnly || a.active) &&
      (q === '' || a.name.toLowerCase().includes(q) || a.code.toLowerCase().includes(q)),
  );
  return TYPE_ORDER.map((type) => ({
    type,
    accounts: kept.filter((a) => a.type === type).sort((a, b) => a.code.localeCompare(b.code)),
  })).filter((section) => section.accounts.length > 0);
}

export type NewAccountProblem = 'code' | 'codeTaken' | 'name';

/** What is wrong with a new account before it is sent; the server checks reserved codes. */
export function newAccountProblems(
  accounts: readonly AccountFull[],
  code: string,
  name: string,
): { code?: NewAccountProblem; name?: NewAccountProblem } {
  const c = code.trim();
  return {
    ...(c === ''
      ? { code: 'code' as const }
      : accounts.some((a) => a.code === c)
      ? { code: 'codeTaken' as const }
      : {}),
    ...(name.trim() === '' ? { name: 'name' as const } : {}),
  };
}

import { describe, expect, it } from 'vitest';

import type { AccountFull } from '../../../api/reportsContracts';
import { STRINGS_EN } from '../../../i18n';
import {
  accountName,
  accountSections,
  amountOf,
  draftProblems,
  hasProblems,
  linesOf,
  newAccountProblems,
  newLine,
  paiseOf,
  partyTypeFor,
  pickable,
  requestOf,
  sideTotals,
  templateOf,
  TEMPLATES,
  twoSided,
  withAmount,
  type DraftLine,
} from './journalDraft';

const line = (over: Partial<DraftLine>): DraftLine => ({ ...newLine('debit'), ...over });

const ACCOUNTS: AccountFull[] = [
  {
    id: 'a2',
    code: '1110',
    name: 'Bank',
    type: 'ASSET',
    normalBalance: 'DEBIT',
    system: true,
    active: true,
  },
  {
    id: 'a1',
    code: '1100',
    name: 'Cash in Hand',
    type: 'ASSET',
    normalBalance: 'DEBIT',
    system: true,
    active: true,
  },
  {
    id: 'a3',
    code: '5900',
    name: 'Other expenses',
    type: 'EXPENSE',
    normalBalance: 'DEBIT',
    system: true,
    active: true,
  },
  {
    id: 'a4',
    code: '6100',
    name: 'Shop rent',
    type: 'EXPENSE',
    normalBalance: 'DEBIT',
    system: false,
    active: false,
  },
];

describe('templates', () => {
  it('are the web eight, in its order, each with texts and a debit and a credit account', () => {
    expect(TEMPLATES.map((t) => t.id)).toEqual([
      'CASH_TO_BANK',
      'BANK_TO_CASH',
      'EXPENSE_CASH',
      'EXPENSE_BANK',
      'OTHER_INCOME_BANK',
      'CUSTOMER_RECEIPT',
      'VENDOR_PAYMENT',
      'BLANK',
    ]);
    for (const t of TEMPLATES) {
      expect(STRINGS_EN[t.label], t.id).toBeTruthy();
      expect(STRINGS_EN[t.line], t.id).toBeTruthy();
    }
    // Cash to bank: the bank gains (debit), cash goes down (credit), as on the web.
    const lines = linesOf(templateOf('CASH_TO_BANK')!);
    expect(lines.map((l) => [l.side, l.accountCode])).toEqual([
      ['debit', '1110'],
      ['credit', '1100'],
    ]);
    expect(templateOf('nope')).toBeNull();
    expect(templateOf(undefined)).toBeNull();
  });

  it('a customer or vendor is asked for on the two party accounts only', () => {
    expect(partyTypeFor('1200')).toBe('CUSTOMER');
    expect(partyTypeFor('2100')).toBe('VENDOR');
    expect(partyTypeFor('1100')).toBeNull();
  });
});

describe('amounts', () => {
  it('reads rupees as whole paise, refusing anything that is not a plain amount above 0', () => {
    expect(paiseOf('500')).toBe(50000);
    expect(paiseOf(' 1,240.5 ')).toBe(124050);
    expect(paiseOf('0.07')).toBe(7);
    expect(paiseOf('0')).toBeNull();
    expect(paiseOf('')).toBeNull();
    expect(paiseOf('12.345')).toBeNull();
    expect(paiseOf('-5')).toBeNull();
    expect(paiseOf('abc')).toBeNull();
    expect(amountOf(124050)).toBe(1240.5);
  });

  it('compares what was typed on each side exactly, with no float drift', () => {
    const lines = [
      line({ side: 'debit', amount: '0.10' }),
      line({ side: 'debit', amount: '0.20' }),
      line({ side: 'credit', amount: '0.30' }),
    ];
    expect(sideTotals(lines)).toEqual({ debit: 30, credit: 30, equal: true });
    expect(sideTotals([line({ amount: '10' }), line({ side: 'credit', amount: '10.01' })])).toEqual(
      { debit: 1000, credit: 1001, equal: false },
    );
    // Nothing typed is not "equal".
    expect(sideTotals([line({}), line({ side: 'credit' })]).equal).toBe(false);
  });

  it('the simple form puts one amount on both sides', () => {
    const lines = withAmount(linesOf(templateOf('CASH_TO_BANK')!), '500');
    expect(twoSided(lines)).not.toBeNull();
    expect(sideTotals(lines)).toEqual({ debit: 50000, credit: 50000, equal: true });
    expect(twoSided([...lines, newLine('debit')])).toBeNull();
    expect(twoSided([newLine('debit'), newLine('debit')])).toBeNull();
  });
});

describe('draftProblems', () => {
  it('a complete two-sided entry has none', () => {
    const lines = withAmount(linesOf(templateOf('EXPENSE_CASH')!), '250.50');
    const problems = draftProblems(lines);
    expect(hasProblems(problems)).toBe(false);
  });

  it('names what each line lacks: account, amount, then the party', () => {
    const noAccount = line({ amount: '10' });
    const noAmount = line({ accountCode: '1100', side: 'credit', amount: 'x' });
    const noParty = line({ accountCode: '1200', side: 'credit', amount: '10' });
    const problems = draftProblems([noAccount, noAmount, noParty]);
    expect(problems.lines).toEqual({
      [noAccount.key]: 'account',
      [noAmount.key]: 'amount',
      [noParty.key]: 'party',
    });
    expect(hasProblems(problems)).toBe(true);
  });

  it('an untouched line is left out; fewer than two amounts or unequal sides are problems', () => {
    const one = [line({ accountCode: '1100', amount: '10' }), newLine('credit')];
    expect(draftProblems(one)).toMatchObject({ lines: {}, tooFew: true, unequal: true });
    const unequal = [
      line({ accountCode: '1110', amount: '10' }),
      line({ accountCode: '1100', side: 'credit', amount: '9.99' }),
    ];
    expect(draftProblems(unequal)).toMatchObject({ lines: {}, tooFew: false, unequal: true });
  });
});

describe('requestOf', () => {
  it('sends one side per line, the day always, the party only on a party account', () => {
    const lines = [
      line({ accountCode: '1100', amount: '407', memo: ' counter ' }),
      line({
        accountCode: '1200',
        side: 'credit',
        amount: '407.00',
        party: { type: 'CUSTOMER', id: 'c1', name: 'Meena Iyer' },
      }),
      newLine('debit'),
    ];
    expect(requestOf('2026-12-31', ' Customer payment received ', lines)).toEqual({
      txnDate: '2026-12-31',
      narration: 'Customer payment received',
      lines: [
        { accountCode: '1100', debit: 407, memo: 'counter' },
        {
          accountCode: '1200',
          credit: 407,
          partyType: 'CUSTOMER',
          partyRefId: 'c1',
          partyDisplayName: 'Meena Iyer',
        },
      ],
    });
  });

  it('drops a party left over from another account and an empty note', () => {
    const body = requestOf('2026-12-31', '  ', [
      line({
        accountCode: '1110',
        amount: '1',
        party: { type: 'VENDOR', id: 'v1', name: 'Gupta' },
      }),
      line({ accountCode: '1100', side: 'credit', amount: '1' }),
    ]);
    expect(body).toEqual({
      txnDate: '2026-12-31',
      lines: [
        { accountCode: '1110', debit: 1 },
        { accountCode: '1100', credit: 1 },
      ],
    });
  });
});

describe('accounts', () => {
  it('offers active accounts by code, and names a code', () => {
    expect(pickable(ACCOUNTS).map((a) => a.code)).toEqual(['1100', '1110', '5900']);
    expect(accountName(ACCOUNTS, '1110')).toBe('Bank');
    expect(accountName(ACCOUNTS, '9999')).toBe('9999');
  });

  it('groups the chart by type in the usual order; a search matches name or code', () => {
    expect(
      accountSections(ACCOUNTS, '').map((s) => [s.type, s.accounts.map((a) => a.code)]),
    ).toEqual([
      ['ASSET', ['1100', '1110']],
      ['EXPENSE', ['5900', '6100']],
    ]);
    expect(accountSections(ACCOUNTS, 'rent').flatMap((s) => s.accounts.map((a) => a.code))).toEqual(
      ['6100'],
    );
    expect(accountSections(ACCOUNTS, '11').flatMap((s) => s.accounts.map((a) => a.code))).toEqual([
      '1100',
      '1110',
    ]);
    expect(
      accountSections(ACCOUNTS, '', { activeOnly: true }).flatMap((s) =>
        s.accounts.map((a) => a.code),
      ),
    ).toEqual(['1100', '1110', '5900']);
  });

  it('a new account needs a code no other account has, and a name', () => {
    expect(newAccountProblems(ACCOUNTS, '', '')).toEqual({ code: 'code', name: 'name' });
    expect(newAccountProblems(ACCOUNTS, ' 6100 ', 'Rent')).toEqual({ code: 'codeTaken' });
    expect(newAccountProblems(ACCOUNTS, '6200', 'Tea')).toEqual({});
  });
});

import { describe, expect, it } from 'vitest';

import type { CreditAccount, CreditEntry } from '../../api/contracts';
import {
  balanceView,
  creditGroups,
  customerAccounts,
  entryView,
  plainNote,
  totalOwed,
} from './creditView';

const account = (
  name: string,
  balance: number,
  partyType: 'CUSTOMER' | 'VENDOR' = 'CUSTOMER',
): CreditAccount => ({
  id: name,
  partyType,
  partyId: name,
  partyDisplayName: name,
  currentBalance: balance,
});

describe('creditView', () => {
  it('reads a customer balance the way the web does', () => {
    expect(balanceView(407)).toEqual({
      tone: 'owes',
      headline: 'Owes you',
      amount: '₹\u00a0407.00',
    });
    expect(balanceView(-50)).toEqual({
      tone: 'ahead',
      headline: 'Paid ahead',
      amount: '₹\u00a050.00',
    });
    expect(balanceView(0.001)).toEqual({
      tone: 'settled',
      headline: 'Settled',
      amount: '₹\u00a00.00',
    });
  });

  it('lists customers who owe first, biggest first, then advances, then settled; no vendors', () => {
    const list = customerAccounts([
      account('Settled', 0),
      account('Small', 14),
      account('Vendor', 900, 'VENDOR'),
      account('Ahead', -20),
      account('Big', 407),
    ]);
    expect(list.map((a) => a.partyDisplayName)).toEqual(['Big', 'Small', 'Ahead', 'Settled']);
  });

  it('keeps settled customers out of "owe you": three groups', () => {
    const groups = creditGroups([
      account('Settled', 0),
      account('Small', 14),
      account('Vendor', 900, 'VENDOR'),
      account('Ahead', -20),
      account('Big', 407),
    ]);
    expect(groups.owing.map((a) => a.partyDisplayName)).toEqual(['Big', 'Small']);
    expect(groups.ahead.map((a) => a.partyDisplayName)).toEqual(['Ahead']);
    expect(groups.settled.map((a) => a.partyDisplayName)).toEqual(['Settled']);
  });

  it("puts the server's ledger notes in plain words and leaves a typed note alone", () => {
    expect(plainNote('Sale due · Inv INV-00038')).toBe('Bill\u00a0INV-00038');
    expect(plainNote('Vendor payable · Inv GT/26/130343')).toBe('Bill\u00a0GT/26/130343');
    expect(plainNote('Paid at the counter')).toBe('Paid at the counter');
    expect(plainNote('  ')).toBeNull();
    expect(plainNote(null)).toBeNull();
  });

  it('totals what customers owe', () => {
    expect(
      totalOwed([
        account('A', 407),
        account('B', 14),
        account('C', -20),
        account('V', 900, 'VENDOR'),
      ]),
    ).toBe(421);
  });

  it('a credit bill raises the balance, a payment lowers it', () => {
    const base = { id: 'e', balanceAfter: 0, createdAt: '2026-12-31T10:00:00Z' };
    expect(
      entryView({
        ...base,
        entryType: 'CHARGE',
        direction: 'INCREASE_DUE',
        amount: 295,
      } as CreditEntry),
    ).toEqual({
      title: 'Bill on credit',
      line: '31\u00a0Dec\u00a02026',
      amount: '₹\u00a0295.00',
      tone: 'owes',
    });
    expect(
      entryView({
        ...base,
        entryType: 'SETTLEMENT',
        direction: 'DECREASE_DUE',
        amount: 100,
        paymentMethod: 'UPI',
        note: 'part',
      } as CreditEntry),
    ).toEqual({
      title: 'Payment received',
      line: '31\u00a0Dec\u00a02026\u00a0· UPI\u00a0· part',
      amount: '₹\u00a0100.00',
      tone: 'paid',
    });
  });
});

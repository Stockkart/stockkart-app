import { describe, expect, it } from 'vitest';

import type { CreditAccount, CreditEntry } from '../../api/contracts';
import { balanceView, customerAccounts, entryView, totalOwed } from './creditView';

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
      line: '31\u00a0Dec\u00a02026 · UPI · part',
      amount: '₹\u00a0100.00',
      tone: 'paid',
    });
  });
});

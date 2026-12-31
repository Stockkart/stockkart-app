import { describe, expect, it } from 'vitest';

import type { CartLine, OpenBillSummary } from '../../api/contracts';
import { amountOn, parseAmount, payPlan, secondMethods } from './payView';
import {
  chargesFormOf,
  chargesFrom,
  chargesLine,
  heldBillName,
  heldBills,
  lineEditFrom,
  lineFormOf,
  lineTerms,
  rateChoices,
} from './sellView';

const LINE = {
  inventoryId: 'a',
  name: 'Salt',
  quantity: 6,
  saleUnit: 'UNT',
  priceToRetail: 28,
  maximumRetailPrice: 30,
  totalAmount: 168,
} as CartLine;

describe('payView', () => {
  it('reads an amount with at most two decimals', () => {
    expect(parseAmount('1,250.50')).toBe(1250.5);
    expect(parseAmount('₹ 40')).toBe(40);
    expect(parseAmount('12.345')).toBeNull();
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
  });

  it('one way puts the whole amount on it', () => {
    const plan = payPlan({
      first: 'ONLINE',
      second: null,
      total: 54,
      firstText: '',
      receivedText: '',
    });
    expect(plan.method).toBe('ONLINE');
    expect(plan.amounts).toEqual({ cashAmount: 0, onlineAmount: 54, creditAmount: 0 });
    expect(plan.usesCredit).toBe(false);
    expect(plan.problems).toEqual({});
  });

  it('two ways: the first amount is typed and the rest fills in', () => {
    const plan = payPlan({
      first: 'CASH',
      second: 'CREDIT',
      total: 840,
      firstText: '500',
      receivedText: '',
    });
    expect(plan.method).toBe('CREDIT_CASH');
    expect(amountOn(plan.amounts, 'CASH')).toBe(500);
    expect(amountOn(plan.amounts, 'CREDIT')).toBe(340);
    expect(plan.usesCredit).toBe(true);
    expect(secondMethods('CASH')).toEqual(['ONLINE', 'CREDIT']);
  });

  it('an empty or too large first amount is a problem, never a guess', () => {
    for (const firstText of ['', '0', '840', '900', 'x']) {
      const plan = payPlan({
        first: 'CASH',
        second: 'ONLINE',
        total: 840,
        firstText,
        receivedText: '',
      });
      expect(plan.problems.splitAmount).toBe(true);
    }
  });

  it('cash handed over is sent only when it is more than the cash due', () => {
    const base = { first: 'CASH' as const, second: null, total: 54, firstText: '' };
    expect(payPlan({ ...base, receivedText: '100' }).cashReceived).toBe(100);
    expect(payPlan({ ...base, receivedText: '54' }).cashReceived).toBeUndefined();
    expect(payPlan({ ...base, receivedText: '50' }).problems.cashReceived).toBe(true);
    // With no cash in the payment the box is not read.
    expect(payPlan({ ...base, first: 'ONLINE', receivedText: '50' }).problems).toEqual({});
  });
});

describe('sellView: a line', () => {
  it('says the price, then the discount and free items when it has them', () => {
    expect(lineTerms(LINE)).toBe('₹\u00a028.00 each');
    expect(
      lineTerms({
        ...LINE,
        saleAdditionalDiscount: 10,
        schemeType: 'FIXED_UNITS',
        schemePayFor: 5,
        schemeFree: 1,
      }),
    ).toContain('10% off');
  });

  it('sends only what differs from the line', () => {
    const form = lineFormOf(LINE);
    expect(form).toEqual({ price: '28', discount: '', payFor: '', free: '' });
    expect(lineEditFrom(LINE, form)).toEqual({ edit: null, problems: {} });
    expect(lineEditFrom(LINE, { ...form, price: '25' }).edit).toEqual({ price: 25 });
    expect(lineEditFrom(LINE, { ...form, discount: '7.5' }).edit).toEqual({ discountPercent: 7.5 });
    expect(lineEditFrom(LINE, { ...form, payFor: '10', free: '1' }).edit).toEqual({
      free: { payFor: 10, free: 1 },
    });
  });

  it('emptied boxes take the discount and the free items off', () => {
    const line = {
      ...LINE,
      saleAdditionalDiscount: 5,
      schemeType: 'FIXED_UNITS' as const,
      schemePayFor: 5,
      schemeFree: 1,
    };
    expect(lineFormOf(line)).toEqual({ price: '28', discount: '5', payFor: '5', free: '1' });
    expect(lineEditFrom(line, { price: '28', discount: '', payFor: '', free: '' }).edit).toEqual({
      discountPercent: 0,
      free: null,
    });
  });

  it('flags what cannot be sent', () => {
    const form = lineFormOf(LINE);
    expect(lineEditFrom(LINE, { ...form, price: '' }).problems).toEqual({ price: true });
    expect(lineEditFrom(LINE, { ...form, discount: '120' }).problems).toEqual({ discount: true });
    expect(lineEditFrom(LINE, { ...form, payFor: '10' }).problems).toEqual({ free: true });
    expect(lineEditFrom(LINE, { ...form, payFor: '0', free: '1' }).problems).toEqual({
      free: true,
    });
  });

  it('a rule rate is picked by name, a hand-typed one by its price', () => {
    expect(
      rateChoices([
        { name: 'Wholesale', price: 25 },
        { name: 'Dealer', price: 24, base: 'priceToRetail' },
        { name: ' ', price: 1 },
      ]),
    ).toEqual([
      { name: 'Wholesale', price: 25, edit: { price: 25 } },
      { name: 'Dealer', price: 24, edit: { rateName: 'Dealer' } },
    ]);
  });
});

describe('sellView: charges and held bills', () => {
  it('sends a charge that changed; an emptied box removes it', () => {
    const bill = { deliveryCharge: 40, otherCharges: null };
    expect(chargesFormOf(bill)).toEqual({ delivery: '40', other: '' });
    expect(chargesFrom(bill, { delivery: '40', other: '' })).toEqual({
      charges: null,
      problems: {},
    });
    expect(chargesFrom(bill, { delivery: '', other: '15' }).charges).toEqual({
      delivery: 0,
      other: 15,
    });
    expect(chargesFrom(bill, { delivery: 'x', other: '' }).problems).toEqual({ delivery: true });
    expect(chargesLine(bill)).toContain('Delivery');
    expect(chargesLine({ deliveryCharge: null, otherCharges: 0 })).toBe('None');
  });

  it('held bills are the other open bills with items, not table bills', () => {
    const row = (id: string, extra: Partial<OpenBillSummary> = {}): OpenBillSummary => ({
      purchaseId: id,
      status: 'CREATED',
      customerName: 'Guest',
      customerPhone: null,
      itemCount: 2,
      grandTotal: 100,
      createdAt: null,
      updatedAt: null,
      ...extra,
    });
    const open = [
      row('now'),
      row('held', { customerName: 'Arjun Patel' }),
      row('empty', { itemCount: 0 }),
      row('table', { tableBill: true }),
    ];
    expect(heldBills(open, 'now').map((b) => b.purchaseId)).toEqual(['held']);
    expect(heldBills(open, null).map((b) => b.purchaseId)).toEqual(['now', 'held']);
    expect(heldBillName(row('x'))).toBe('No customer');
    expect(heldBillName(row('x', { customerName: 'Arjun Patel' }))).toBe('Arjun Patel');
  });
});

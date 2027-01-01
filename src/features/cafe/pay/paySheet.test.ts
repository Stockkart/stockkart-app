import { describe, expect, it } from 'vitest';

import type { CartLine } from '../../../api/contracts';
import type { CafeBill, CafeTableBoard } from '../../../api/cafeContracts';
import {
  amountToCollect,
  billBreakdown,
  breakdownAmountText,
  cashQuickAmounts,
  changeDue,
  paidMessage,
  parseCash,
  payAmountText,
  payLines,
  payPayload,
  staysTaken,
  summaryText,
  unsentCount,
} from './paySheet';

const plain = (text: string) => text.replace(/\u00a0/g, ' ');
const line = (over: Partial<CartLine> = {}): CartLine => ({
  name: 'Masala Dosa',
  quantity: 2,
  maximumRetailPrice: null,
  priceToRetail: 90,
  totalAmount: 180,
  ...over,
});
const bill = (over: Partial<CafeBill> = {}): CafeBill => ({
  purchaseId: 'p1',
  items: [line()],
  subTotal: 180,
  taxTotal: 9,
  grandTotal: 189,
  status: 'CREATED',
  ...over,
});

describe('what the counter collects', () => {
  it("the bill's total, or what is left on a bill partly paid from the table", () => {
    expect(amountToCollect(bill())).toBe(189);
    expect(amountToCollect(bill({ prepaidAmount: 100, amountToCollect: 89 }))).toBe(89);
    expect(amountToCollect(bill({ prepaidAmount: 189, amountToCollect: null }))).toBe(0);
    expect(amountToCollect(bill({ grandTotal: null }))).toBe(0);
  });

  it('one tender takes the whole amount', () => {
    expect(payPayload('p1', 'CASH', 189.004)).toEqual({
      purchaseId: 'p1',
      status: 'COMPLETED',
      paymentMethod: 'CASH',
      cashAmount: 189,
      onlineAmount: 0,
      creditAmount: 0,
    });
    expect(payPayload('p1', 'ONLINE', 50)).toMatchObject({ cashAmount: 0, onlineAmount: 50 });
  });
});

describe('words', () => {
  it('whole rupees drop the paise', () => {
    expect(plain(payAmountText(860))).toBe('₹ 860');
    expect(plain(payAmountText(195.5))).toBe('₹ 195.50');
  });

  it('the message after a payment', () => {
    expect(plain(paidMessage('T2', 360, 'CASH'))).toBe('T2 paid ₹ 360 · Cash');
    expect(plain(paidMessage('T1', 860, 'ONLINE', { staysTaken: true }))).toBe(
      'T1 paid ₹ 860 · Online · mark Served when the food is out',
    );
    expect(plain(paidMessage('Token 14', 360, 'CASH', { sent: true, change: 40 }))).toBe(
      'Token 14 paid ₹ 360 · Cash · KOT sent · return ₹ 40',
    );
  });

  it('the line that opens the receipt', () => {
    expect(
      plain(summaryText(bill({ items: [line(), line({ quantity: 7 })], taxTotal: 40.96 }))),
    ).toBe('9 items · incl. ₹ 40.96 GST');
    expect(plain(summaryText(bill({ items: [line({ quantity: 1 })], taxTotal: 0 })))).toBe(
      '1 item',
    );
  });

  it('receipt amounts keep two decimals; a discount reads with a minus', () => {
    expect(plain(breakdownAmountText(42.857))).toBe('₹ 42.86');
    expect(plain(breakdownAmountText(-5))).toBe('−₹ 5.00');
  });
});

describe('the guest keeps the table', () => {
  const board = (paidNotServed: boolean): CafeTableBoard => ({
    multipleCustomers: true,
    tables: [
      {
        id: 't1',
        name: 'T1',
        active: true,
        sessions: [
          {
            groupId: 'g1',
            purchaseId: 'p1',
            billStatus: 'COMPLETED',
            customerName: null,
            openedAt: null,
            amountDue: 0,
            amountPaid: 0,
            waitingCount: 0,
            stalledCount: 0,
            paidOnly: false,
            paidNotServed,
          },
        ],
      },
    ],
  });

  it('only when the board still holds the bill as paid and not served', () => {
    expect(staysTaken(board(true), 'p1')).toBe(true);
    expect(staysTaken(board(false), 'p1')).toBe(false);
    expect(staysTaken(board(true), 'other')).toBe(false);
    expect(staysTaken(null, 'p1')).toBe(false);
  });
});

describe('the receipt', () => {
  it('lists the lines with extras and the note', () => {
    expect(
      payLines([
        line({ extras: [{ groupId: 'g', name: 'Cheese', price: 20 }], note: ' no onion ' }),
        line({ name: 'Chai', quantity: 1, totalAmount: null }),
      ]).map((l) => [l.name, l.quantity, l.amount, plain(l.detail)]),
    ).toEqual([
      ['Masala Dosa', 2, 180, 'Cheese · no onion'],
      ['Chai', 1, 0, ''],
    ]);
    expect(payLines(null)).toEqual([]);
  });

  it('counts the lines the kitchen lacks', () => {
    expect(
      unsentCount([
        line({ baseQuantity: 2, kotSentQuantity: 2 }),
        line({ baseQuantity: 2, kotSentQuantity: 1 }),
        line({ quantity: 1 }),
        line({ quantity: 0, baseQuantity: 0, kotSentQuantity: 1 }),
      ]),
    ).toBe(2);
  });

  it('subtotal, CGST and SGST with the one rate, round off, total', () => {
    const rows = billBreakdown(
      bill({
        items: [line({ cgst: '2.5', sgst: '2.5' }), line({ cgst: '2.5', sgst: '2.5' })],
        subTotal: 819.04,
        cgstAmount: 20.48,
        sgstAmount: 20.48,
        taxTotal: 40.96,
        grandTotal: 860,
      }),
    );
    expect(rows.map((r) => [r.label, r.amount])).toEqual([
      ['Subtotal', 819.04],
      ['CGST 2.5%', 20.48],
      ['SGST 2.5%', 20.48],
      ['Total', 860],
    ]);
    expect(rows[3].strong).toBe(true);
  });

  it('mixed rates lose the rate; charges, a discount and the round off are listed', () => {
    const rows = billBreakdown(
      bill({
        items: [line({ cgst: '2.5', sgst: '2.5' }), line({ cgst: '6', sgst: '6' })],
        subTotal: 100,
        deliveryCharge: 20,
        otherCharges: 10,
        cgstAmount: 4,
        sgstAmount: 4,
        taxTotal: 9,
        saleAdditionalDiscountTotal: 5,
        grandTotal: 134.4,
      }),
    );
    expect(rows.map((r) => [r.label, r.amount])).toEqual([
      ['Subtotal', 100],
      ['Delivery charge', 20],
      ['Other charges', 10],
      ['CGST', 4],
      ['SGST', 4],
      ['Other tax', 1],
      ['Discount', -5],
      ['Round off', 0.4],
      ['Total', 134.4],
    ]);
  });

  it('one Tax row without a split; a bill partly paid at the table says what is left', () => {
    const rows = billBreakdown(
      bill({
        subTotal: 180,
        taxTotal: 9,
        grandTotal: 189,
        prepaidAmount: 100,
        amountToCollect: 89,
      }),
    );
    expect(rows.map((r) => [r.label, r.amount, r.strong ?? false])).toEqual([
      ['Subtotal', 180, false],
      ['Tax', 9, false],
      ['Total', 189, true],
      ['Paid at the table', -100, false],
      ['To collect', 89, true],
    ]);
  });
});

describe('cash received', () => {
  it('reads what was typed; blank or not money is nothing', () => {
    expect(parseCash(' ₹1,000 ')).toBe(1000);
    expect(parseCash('900.5')).toBe(900.5);
    expect(parseCash('')).toBeNull();
    expect(parseCash('12.345')).toBeNull();
    expect(parseCash('abc')).toBeNull();
  });

  it('offers the next round notes above the amount', () => {
    expect(cashQuickAmounts(860)).toEqual([900, 1000, 2000]);
    expect(cashQuickAmounts(120)).toEqual([150, 200, 500]);
    // A round amount is offered only the bigger notes; an exact ₹2000 none.
    expect(cashQuickAmounts(100)).toEqual([500, 2000]);
    expect(cashQuickAmounts(2000)).toEqual([]);
    expect(cashQuickAmounts(0)).toEqual([]);
  });

  it('the change, negative when the cash is short', () => {
    expect(changeDue(860, 1000)).toBe(140);
    expect(changeDue(860, 800)).toBe(-60);
    expect(changeDue(195.5, 200)).toBe(4.5);
  });
});

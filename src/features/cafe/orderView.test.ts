import { describe, expect, it } from 'vitest';

import type { CartLine, CartResponse } from '../../api/contracts';
import type { CafeTableOrder } from '../../api/cafeContracts';
import {
  canReject,
  istTime,
  kitchenGap,
  lineKitchen,
  mainAction,
  needsCashier,
  owesMoneyBack,
  phoneOrderAction,
} from './orderView';

const dish = (over: Partial<CartLine>): CartLine => ({
  sellableRef: 'menu:d1',
  sellMode: 'menu',
  name: 'Chai',
  quantity: 1,
  maximumRetailPrice: null,
  priceToRetail: 30,
  totalAmount: 30,
  ...over,
});
const bill = (items: CartLine[], status = 'CREATED'): CartResponse => ({
  purchaseId: 'p1',
  items,
  subTotal: 0,
  taxTotal: 0,
  grandTotal: 100,
  status,
});
const order = (over: Partial<CafeTableOrder>): CafeTableOrder => ({
  id: 'o1',
  orderNo: 7,
  tableId: 't1',
  tableName: 'T1',
  groupId: 'g1',
  status: 'READY',
  customerName: 'Sneha',
  lines: [],
  amount: 100,
  paid: 0,
  balance: 100,
  createdAt: null,
  ...over,
});

describe('a line in the kitchen', () => {
  it('compares plates on the bill with plates sent', () => {
    expect(lineKitchen(dish({ baseQuantity: 2 }))).toEqual({ kind: 'unsent', count: 2, sent: 0 });
    expect(lineKitchen(dish({ baseQuantity: 3, kotSentQuantity: 1 }))).toEqual({
      kind: 'unsent',
      count: 2,
      sent: 1,
    });
    expect(lineKitchen(dish({ baseQuantity: 2, kotSentQuantity: 2 }))).toEqual({
      kind: 'sent',
      count: 2,
    });
    expect(lineKitchen(dish({ quantity: 0, baseQuantity: 0, kotSentQuantity: 2 }))).toEqual({
      kind: 'cancel',
      count: 2,
    });
  });

  it('a stock lot has no kitchen state', () => {
    expect(lineKitchen(dish({ sellMode: 'sku', sellableRef: 'inventory:l1' }))).toEqual({
      kind: 'none',
    });
    expect(lineKitchen(dish({ sellMode: null, sellableRef: 'inventory:l1' }))).toEqual({
      kind: 'none',
    });
  });

  it('adds up unsent plates and cancellations over the bill', () => {
    expect(
      kitchenGap([
        dish({ baseQuantity: 2 }),
        dish({ baseQuantity: 1, kotSentQuantity: 1 }),
        dish({ quantity: 0, baseQuantity: 0, kotSentQuantity: 1 }),
      ]),
    ).toEqual({ unsent: 2, cancels: 1 });
  });
});

describe('the main button', () => {
  it('Send to kitchen, then Pay, then Served, then Free table', () => {
    expect(
      mainAction({ bill: bill([dish({ baseQuantity: 2 })]), cooking: 0, paidOnly: false }),
    ).toEqual({ kind: 'send', count: 2 });
    const sent = bill([dish({ baseQuantity: 2, kotSentQuantity: 2 })]);
    expect(mainAction({ bill: sent, cooking: 1, paidOnly: false })).toEqual({ kind: 'pay' });
    expect(mainAction({ bill: null, cooking: 1, paidOnly: false })).toEqual({
      kind: 'served',
      count: 1,
    });
    expect(mainAction({ bill: bill([], 'COMPLETED'), cooking: 0, paidOnly: true })).toEqual({
      kind: 'free',
    });
    expect(mainAction({ bill: null, cooking: 0, paidOnly: false })).toEqual({ kind: 'add' });
  });

  it('a cancellation waiting for the kitchen comes before Pay', () => {
    const b = bill([dish({ quantity: 0, baseQuantity: 0, kotSentQuantity: 1 })]);
    expect(mainAction({ bill: b, cooking: 0, paidOnly: false })).toEqual({
      kind: 'cancel',
      count: 1,
    });
  });

  it('a paid bill no longer offers Send or Pay', () => {
    const b = bill([dish({ baseQuantity: 2 })], 'COMPLETED');
    expect(mainAction({ bill: b, cooking: 2, paidOnly: false }).kind).toBe('served');
  });
});

describe('phone orders', () => {
  it('one button by status', () => {
    expect(phoneOrderAction(order({ status: 'AWAITING_PAYMENT' }))).toEqual({ kind: 'pay' });
    expect(
      phoneOrderAction(
        order({ status: 'CUSTOMER_SAYS_PAID', paidClaimedAt: '2026-12-31T05:00:00Z' }),
      ),
    ).toEqual({ kind: 'check', claimedAt: '2026-12-31T05:00:00Z' });
    expect(phoneOrderAction(order({ status: 'READY' }))).toEqual({ kind: 'kitchen' });
    expect(phoneOrderAction(order({ status: 'SENT', kotPending: true }))).toEqual({
      kind: 'kitchen',
    });
    expect(phoneOrderAction(order({ status: 'SENT' }))).toEqual({ kind: 'served' });
    expect(phoneOrderAction(order({ status: 'SENT', deliveredAt: 'x' }))).toEqual({ kind: 'none' });
  });

  it('money owed back wins (rejected after paying, sold out, negative balance)', () => {
    expect(owesMoneyBack(order({ status: 'REJECTED', paid: 50, balance: -50 }))).toBe(true);
    expect(owesMoneyBack(order({ soldOut: true, paid: 50, balance: 0 }))).toBe(true);
    expect(owesMoneyBack(order({ balance: -10 }))).toBe(true);
    expect(owesMoneyBack(order({ status: 'REJECTED', paid: 0, balance: 0 }))).toBe(false);
    expect(phoneOrderAction(order({ status: 'REJECTED', paid: 50, balance: -50 }))).toEqual({
      kind: 'handBack',
    });
  });

  it('needs the cashier until sent; reject only before the kitchen', () => {
    expect(needsCashier(order({ status: 'READY' }))).toBe(true);
    expect(needsCashier(order({ status: 'SENT' }))).toBe(false);
    expect(needsCashier(order({ status: 'SENT', kotPending: true }))).toBe(true);
    expect(canReject(order({ status: 'READY' }))).toBe(true);
    expect(canReject(order({ status: 'SENT' }))).toBe(false);
  });

  it('times read in India time', () => {
    expect(istTime('2026-12-31T05:00:00Z')).toBe('10:30\u00a0am');
    expect(istTime(null)).toBe('');
    expect(istTime('nope')).toBe('');
  });
});

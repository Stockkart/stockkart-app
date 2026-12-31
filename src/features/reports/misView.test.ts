import { describe, expect, it } from 'vitest';

import type { MisMoneyRow } from '../../api/contracts';
import {
  hasMore,
  moneyFigures,
  moneyItem,
  paidHow,
  salesItem,
  stockFlags,
  stockItem,
  txnTypesFor,
} from './misView';

const ROW: MisMoneyRow = {
  txnId: 'abcd1234ef',
  txnType: 'SALE',
  txnTypeLabel: 'Sale',
  partyId: 'c1',
  partyName: 'Meena Iyer',
  txnDate: '2026-12-31',
  refNo: 'INV-00039',
  totalAmount: 140,
  cashAmount: 0,
  onlineAmount: 0,
  creditAmount: 140,
  balanceAfter: 407,
  opening: false,
};

describe('misView', () => {
  it('type chips send one type, or none for All', () => {
    expect(txnTypesFor('ALL')).toBeUndefined();
    expect(txnTypesFor('PAYMENT')).toEqual(['PAYMENT']);
  });

  it('money cards are the server totals, with today balance labelled', () => {
    const figures = moneyFigures(
      {
        openingBalanceTotal: 0,
        periodCashTotal: 139,
        periodOnlineTotal: 0,
        periodCreditTotal: 547,
        periodPurchaseOrSaleTotal: 686,
        currentBalanceTotal: 547,
      },
      'customer',
    );
    expect(figures[0]).toEqual({
      key: 'now',
      label: 'Customers owe you now',
      value: '₹\u00a0547.00',
      line: "Today's balance, whatever the dates",
    });
    expect(figures.map((f) => f.value)).toEqual([
      '₹\u00a0547.00',
      '₹\u00a00.00',
      '₹\u00a0686.00',
      '₹\u00a0139.00',
      '₹\u00a00.00',
      '₹\u00a0547.00',
    ]);
  });

  it('a row is one detail line and how it was paid; the split and balance open in a sheet', () => {
    const item = moneyItem(ROW, 0);
    expect(item).toMatchObject({
      title: 'Meena Iyer',
      line: 'Sale\u00a0· INV-00039\u00a0· 31\u00a0Dec\u00a02026',
      value: '₹\u00a0140.00',
      valueLine: 'On credit',
    });
    expect(item.detail).toBeUndefined();
    expect(item.more?.map((f) => [f.label, f.value])).toEqual([
      ['Amount', '₹\u00a0140.00'],
      ['Cash', '₹\u00a00.00'],
      ['Online', '₹\u00a00.00'],
      ['On credit', '₹\u00a0140.00'],
      ['Balance after this', '₹\u00a0407.00'],
    ]);
    expect(paidHow(100, 40, 0)).toBe('Cash + Online');
    expect(paidHow(0, 0, 0)).toBe('');
    expect(
      moneyItem({ ...ROW, opening: true, txnType: 'OPENING', balanceAfter: 12 }, 1),
    ).toMatchObject({
      line: 'Brought forward on 31\u00a0Dec\u00a02026',
      value: '₹\u00a012.00',
      muted: true,
    });
  });

  it('sales days and stock rows read server fields', () => {
    const day = salesItem({
      date: '2026-12-31',
      orderCount: 4,
      cash: 139,
      online: 0,
      credit: 547,
      grandTotal: 686,
      tax: 50.44,
      profit: 55.56,
      refundCount: 0,
      refundAmount: 0,
      netSales: 686,
    });
    expect(day).toMatchObject({
      title: '31\u00a0Dec\u00a02026',
      line: '4 bills',
      value: '₹\u00a0686.00',
    });
    expect(day.more?.map((f) => [f.label, f.value])).toEqual([
      ['Net sales', '₹\u00a0686.00'],
      ['Bills total', '₹\u00a0686.00'],
      ['Cash', '₹\u00a0139.00'],
      ['Online', '₹\u00a00.00'],
      ['On credit', '₹\u00a0547.00'],
      ['Profit', '₹\u00a055.56'],
    ]);
    expect(
      stockItem({
        inventoryId: 'i1',
        name: 'Atta',
        lotId: 'LOT-1',
        barcode: null,
        onHand: 3,
        costValue: 765,
        sellValue: 885,
        lowStock: true,
        deadStock: false,
      }),
    ).toMatchObject({
      // The lot id (LOT-…) is a system code: it stays off the row.
      line: '3 on hand\u00a0· sells for ₹\u00a0885.00',
      value: '₹\u00a0765.00',
      valueLine: 'at cost',
      flag: 'Low stock',
    });
    expect(stockFlags('dead')).toEqual({ deadStockOnly: true });
    expect(stockFlags('all')).toEqual({});
    expect(hasMore(50, 51)).toBe(true);
  });
});

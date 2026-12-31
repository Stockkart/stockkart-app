import { describe, expect, it } from 'vitest';

import type { MisMoneyRow } from '../../api/contracts';
import {
  DAY_SERIES,
  dayTrend,
  hasMore,
  MONEY_FILTERS,
  moneyFigures,
  moneyFilterFor,
  moneyItem,
  paidHow,
  paidSlices,
  salesItem,
  stockFlags,
  stockItem,
  stockValueParts,
  toggleType,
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
  it("ticked types are sent in the side's order; none or all of them sends nothing", () => {
    expect(txnTypesFor('vendor', [])).toBeUndefined();
    expect(txnTypesFor('vendor', ['RETURN', 'PURCHASE'])).toEqual(['PURCHASE', 'RETURN']);
    expect(
      txnTypesFor('vendor', ['PURCHASE', 'PAYMENT', 'RETURN', 'CREDIT_CHARGE']),
    ).toBeUndefined();
    // A type of the other side is never sent.
    expect(txnTypesFor('customer', ['PURCHASE', 'SALE'])).toEqual(['SALE']);
    expect(toggleType(['SALE'], 'REFUND')).toEqual(['SALE', 'REFUND']);
    expect(toggleType(['SALE', 'REFUND'], 'SALE')).toEqual(['REFUND']);
    expect(moneyFilterFor('ALL')).toBeUndefined();
    expect(moneyFilterFor('MIXED')).toBe('MIXED');
    expect(MONEY_FILTERS.map((f) => f.value)).toEqual([
      'ALL',
      'HAS_CASH',
      'HAS_ONLINE',
      'HAS_CREDIT',
      'FULLY_PAID',
      'MIXED',
    ]);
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
      ['GST', '₹\u00a050.44'],
      ['Profit', '₹\u00a055.56'],
    ]);
    // The web's other columns show when the server sends them.
    const full = salesItem({
      date: '2026-12-31',
      orderCount: 4,
      cash: 139,
      online: 0,
      credit: 547,
      grandTotal: 686,
      tax: 50.44,
      profit: 55.56,
      refundCount: 1,
      refundAmount: 20,
      netSales: 666,
      subTotal: 635.56,
      discount: 12,
      cost: 580,
      margin: 8.1,
    });
    expect(full.more?.map((f) => f.key)).toEqual([
      'net',
      'gross',
      'refunds',
      'cash',
      'online',
      'credit',
      'subTotal',
      'tax',
      'discount',
      'cost',
      'profit',
      'margin',
    ]);
    const row = stockItem({
      inventoryId: 'i2',
      name: 'Rice',
      barcode: '8901',
      onHand: 4,
      threshold: 5,
      costPrice: 50,
      sellPrice: 60,
      costValue: 200,
      sellValue: 240,
      potentialProfit: 40,
      soldCount: 9,
      lowStock: true,
      deadStock: false,
    });
    expect(row.more?.map((f) => [f.label, f.value])).toEqual([
      ['On hand', '4'],
      ['Low-stock alert at', '5'],
      ['Sold so far', '9'],
      ['Cost price each', '₹\u00a050.00'],
      ['Selling price each', '₹\u00a060.00'],
      ['Value at cost', '₹\u00a0200.00'],
      ['Value at selling price', '₹\u00a0240.00'],
      ['Possible profit', '₹\u00a040.00'],
      ['Barcode', '8901'],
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
    expect(stockFlags('both')).toEqual({ lowStockOnly: true, deadStockOnly: true });
    expect(stockFlags('all')).toEqual({});
    expect(hasMore(50, 51)).toBe(true);
  });

  it('charts place server figures: the days oldest first, the three ways bills were paid', () => {
    const row = (date: string, netSales: number) => ({
      date,
      orderCount: 2,
      cash: 0,
      online: 0,
      credit: 0,
      grandTotal: netSales + 10,
      tax: 0,
      profit: 5,
      refundCount: 0,
      refundAmount: 0,
      netSales,
    });
    const points = dayTrend([row('2026-12-31', 300), row('2026-12-29', 100)]);
    expect(points.map((p) => [p.short, p.long, p.values.net, p.values.gross])).toEqual([
      ['29\u00a0Dec', '29\u00a0Dec\u00a02026', 100, 110],
      ['31\u00a0Dec', '31\u00a0Dec\u00a02026', 300, 310],
    ]);
    expect(DAY_SERIES().map((s) => s.label)).toEqual([
      'Net sales',
      'Profit',
      'Bills total',
      'Bills',
    ]);
    expect(
      paidSlices({
        count: 4,
        gross: 686,
        tax: 0,
        cashTotal: 139,
        onlineTotal: 0,
        creditTotal: 547,
        profit: 0,
        refundCount: 0,
        refundAmount: 0,
        netSales: 686,
      }).map((s) => [s.label, s.value, s.text]),
    ).toEqual([
      ['Cash', 139, '₹\u00a0139.00'],
      ['Online', 0, '₹\u00a00.00'],
      ['On credit', 547, '₹\u00a0547.00'],
    ]);
    expect(
      stockValueParts({
        lotCount: 1,
        onHandQty: 3,
        costValuation: 765,
        sellValuation: 885,
        potentialProfit: 120,
        lowStockCount: 1,
        deadStockCount: 0,
      }).map((s) => s.text),
    ).toEqual(['₹\u00a0765.00', '₹\u00a0120.00']);
  });
});

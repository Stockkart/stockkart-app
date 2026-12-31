import { describe, expect, it } from 'vitest';

import type { MisMoneyRow } from '../../api/contracts';
import {
  hasMore,
  moneyFigures,
  moneyItem,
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

  it('a row shows the split and the party balance after it; opening rows are quiet', () => {
    expect(moneyItem(ROW, 0)).toMatchObject({
      title: 'Meena Iyer',
      line: 'Sale · INV-00039 · 31\u00a0Dec\u00a02026',
      detail:
        'Cash ₹\u00a00.00 · Online ₹\u00a00.00 · Credit ₹\u00a0140.00\nMeena Iyer after this: ₹\u00a0407.00',
      value: '₹\u00a0140.00',
    });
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
      line: '4 bills · total ₹\u00a0686.00',
      value: '₹\u00a0686.00',
    });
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
    ).toMatchObject({ line: '3 on hand · LOT-1', value: '₹\u00a0765.00', flag: 'Low stock' });
    expect(stockFlags('dead')).toEqual({ deadStockOnly: true });
    expect(stockFlags('all')).toEqual({});
    expect(hasMore(50, 51)).toBe(true);
  });
});

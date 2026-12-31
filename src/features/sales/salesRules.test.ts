import { describe, expect, it } from 'vitest';

import type {
  CustomerReturn,
  LotDetail,
  SaleSummary,
  ShopAccess,
  VendorBill,
} from '../../api/contracts';
import { countBillOf, correctionBillFields, lotAsItem } from './countBill';
import { estimateActions, estimateStore, sellTabBusy } from './estimateView';
import {
  editablePriceFields,
  grantedPriceFields,
  priceChanges,
  priceFormOf,
  sellPrice,
} from './pricingView';
import {
  billLotIds,
  canRefundOnCredit,
  customerReturnRequest,
  maxReturnableBaseUnits,
  maxReturnableSellUnits,
  returnableLines,
  returnMethods,
  sellUnitsToBaseQuantity,
  stepQuantity,
  totalChosen,
  vendorReturnRequest,
  vendorReturnRows,
} from './returnsView';
import {
  appendPage,
  canShareInvoice,
  dateTimeIst,
  looksLikeInvoiceNo,
  methodLabel,
  phonePrinterType,
  rangeDays,
  rowDay,
  saleSearchOf,
  saleStatusLabel,
  shownSales,
} from './salesView';

const sale = (over: Partial<SaleSummary> = {}): SaleSummary => ({
  purchaseId: 'p1',
  invoiceNo: 'INV-1',
  status: 'COMPLETED',
  soldAt: '2026-12-31T04:42:00Z',
  paymentMethod: 'CASH',
  customerId: 'c1',
  customerName: 'Meena',
  customerPhone: null,
  subTotal: 100,
  taxTotal: 5,
  grandTotal: 105,
  items: [
    {
      inventoryId: 'l1',
      sellableRef: 'inventory:l1',
      lineRef: null,
      name: 'Maggi',
      quantity: 3,
      priceToRetail: 14,
      maximumRetailPrice: 14,
      totalAmount: 42,
    },
    {
      inventoryId: null,
      sellableRef: 'inventory:l2',
      lineRef: 'r2',
      name: 'Atta',
      quantity: 1.5,
      priceToRetail: 60,
      maximumRetailPrice: 60,
      totalAmount: 90,
    },
  ],
  ...over,
});

describe('a day on a list row', () => {
  it('drops the year in the current year only, for a day or an instant', () => {
    expect(rowDay('2026-12-31', '2026-12-31')).toBe('31\u00a0Dec');
    expect(rowDay('2025-12-31', '2026-12-31')).toBe('31\u00a0Dec\u00a02025');
    expect(rowDay('2026-12-31T05:00:00Z', '2026-12-31')).toBe('31\u00a0Dec');
    expect(rowDay(null)).toBe('');
    expect(rowDay('soon')).toBe('soon');
  });
});

describe('history', () => {
  it('date chips are inclusive India days', () => {
    expect(rangeDays('today', '2026-12-31')).toEqual({ from: '2026-12-31', to: '2026-12-31' });
    expect(rangeDays('week', '2026-12-31')).toEqual({ from: '2026-12-25', to: '2026-12-31' });
    expect(rangeDays('month', '2026-03-01')).toEqual({ from: '2026-01-31', to: '2026-03-01' });
    expect(rangeDays('all', '2026-12-31')).toEqual({});
  });

  it('one search box: an invoice number or a customer', () => {
    expect(looksLikeInvoiceNo('INV-0042')).toBe(true);
    expect(looksLikeInvoiceNo('42')).toBe(true);
    expect(looksLikeInvoiceNo('9845012345')).toBe(false);
    expect(looksLikeInvoiceNo('Meena Iyer')).toBe(false);
    expect(saleSearchOf(' INV-9 ', 'today', '2026-12-31')).toEqual({
      from: '2026-12-31',
      to: '2026-12-31',
      invoiceNo: 'INV-9',
    });
    expect(saleSearchOf('meena', 'all', '2026-12-31')).toEqual({ customer: 'meena' });
  });

  it('shows paid, returned and cancelled bills with a number only', () => {
    const rows = shownSales([
      sale(),
      sale({ purchaseId: 'open', status: 'CREATED' }),
      sale({ purchaseId: 'est', status: 'CANCELLED', invoiceNo: null }),
      sale({ purchaseId: 'c', status: 'CANCELLED' }),
    ]);
    expect(rows.map((r) => r.purchaseId)).toEqual(['p1', 'c']);
  });

  it('words for status and method; only a paid bill shares', () => {
    expect(saleStatusLabel('CANCELLED')).toBe('Cancelled');
    expect(saleStatusLabel('ODD')).toBe('ODD');
    expect(methodLabel('ONLINE')).toBe('UPI');
    expect(methodLabel('CASH_ONLINE')).toBe('Cash online');
    expect(methodLabel(null)).toBeNull();
    expect(canShareInvoice({ status: 'COMPLETED' })).toBe(true);
    expect(canShareInvoice({ status: 'CANCELLED' })).toBe(false);
  });

  it('asks for A4 or the 3-inch receipt, never dot-matrix', () => {
    expect(phonePrinterType({ defaultPrinterType: 'NORMAL' })).toBe('NORMAL');
    expect(phonePrinterType({ defaultPrinterType: 'THERMAL_3INCH' })).toBe('THERMAL_3INCH');
    expect(phonePrinterType({ defaultPrinterType: 'DOT_MATRIX' })).toBe('THERMAL_3INCH');
    expect(phonePrinterType(null)).toBe('THERMAL_3INCH');
  });

  it('dates in India time; pages append without repeats', () => {
    expect(dateTimeIst('2026-12-31T04:42:00Z')).toBe('31\u00a0Dec, 10:12\u00a0am');
    expect(dateTimeIst('not a date')).toBe('not a date');
    expect(appendPage([{ id: 'a' }, { id: 'b' }], [{ id: 'b' }, { id: 'c' }], (r) => r.id)).toEqual(
      [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
    );
  });
});

describe('customer return', () => {
  const earlier: CustomerReturn[] = [
    {
      refundId: 'r',
      creditNoteNo: 'CN-1',
      purchaseId: 'p1',
      invoiceNo: 'INV-1',
      customerName: null,
      customerPhone: null,
      refundAmount: 14,
      totalItemsRefunded: 1,
      reason: null,
      createdAt: null,
      refundedItems: [
        { inventoryId: 'l1', sellableRef: null, lineRef: null, name: 'Maggi', quantity: 1 },
      ],
    },
    {
      refundId: 'other bill',
      creditNoteNo: null,
      purchaseId: 'p9',
      invoiceNo: null,
      customerName: null,
      customerPhone: null,
      refundAmount: 1,
      totalItemsRefunded: 1,
      reason: null,
      createdAt: null,
      refundedItems: [
        { inventoryId: 'l1', sellableRef: null, lineRef: null, name: 'Maggi', quantity: 2 },
      ],
    },
  ];

  it('caps each line at sold minus earlier returns, in whole units', () => {
    const lines = returnableLines(sale(), earlier);
    expect(lines.map((l) => [l.sold, l.returned, l.max])).toEqual([
      [3, 1, 2],
      [1.5, 0, 1],
    ]);
    expect(stepQuantity(2, 1, 2)).toBe(2);
    expect(stepQuantity(0, -1, 2)).toBe(0);
  });

  it('sends the bare batch id, the line ref, whole quantities and one method', () => {
    const lines = returnableLines(sale(), earlier);
    const q = { [lines[0].key]: 5, [lines[1].key]: 1 };
    expect(totalChosen(q)).toBe(6);
    expect(customerReturnRequest(sale(), lines, q, 'ONLINE', ' damaged ')).toEqual({
      purchaseId: 'p1',
      paymentMethod: 'ONLINE',
      reason: 'damaged',
      items: [
        { inventoryId: 'l1', quantity: 2 },
        { inventoryId: 'l2', lineRef: 'r2', quantity: 1 },
      ],
    });
    expect(customerReturnRequest(sale(), lines, {}, 'CASH', '')).toBeNull();
  });

  it('credit only for a named customer (not the walk-in one)', () => {
    expect(canRefundOnCredit(sale())).toBe(true);
    expect(canRefundOnCredit(sale({ customerName: null }))).toBe(false);
    expect(returnMethods(false)).toEqual(['CASH', 'ONLINE']);
  });
});

describe('supplier return: the web unit math', () => {
  const lot = (over: Partial<LotDetail>): LotDetail => ({
    inventoryId: 'l1',
    lotId: 'vb1',
    name: 'Maggi',
    currentCount: 4,
    currentBaseCount: 48,
    unitConversions: { factor: 12 },
    priceToRetail: 14,
    maximumRetailPrice: 14,
    ...over,
  });

  it('caps at the lesser of base stock and count × pack size (VendorReturnPage.tsx)', () => {
    expect(maxReturnableBaseUnits(lot({}), 10)).toBe(48);
    expect(maxReturnableBaseUnits(lot({ currentBaseCount: 30 }), 10)).toBe(30);
    expect(maxReturnableBaseUnits(undefined, 6)).toBe(6);
    expect(maxReturnableSellUnits(lot({ currentBaseCount: 30 }), 10)).toBe(2);
    expect(maxReturnableSellUnits(lot({ unitConversions: null, currentBaseCount: 4 }), 10)).toBe(4);
    expect(sellUnitsToBaseQuantity(lot({}), 2)).toBe(24);
    expect(sellUnitsToBaseQuantity(lot({ unitConversions: { factor: 0 } }), 2)).toBe(2);
  });

  const bill: VendorBill = {
    id: 'vb1',
    vendorId: 'v1',
    vendorName: 'Karnataka Traders',
    invoiceNo: 'KT-9',
    invoiceDate: '2026-12-30',
    invoiceTotal: 500,
    paymentMethod: 'CASH',
    paidAmount: 500,
    lineCount: 3,
    createdAt: null,
    lineSubTotal: 480,
    taxTotal: 20,
    lines: [
      { lineIndex: 0, name: 'Maggi', barcode: null, count: 4, costPrice: 10, inventoryId: 'l1' },
      { lineIndex: 1, name: 'Old line', barcode: null, count: 1, costPrice: 5, inventoryId: null },
      { lineIndex: 2, name: 'Maggi', barcode: null, count: 1, costPrice: 10, inventoryId: 'l1' },
      { lineIndex: 3, name: 'Gone', barcode: null, count: 1, costPrice: 5, inventoryId: 'lx' },
    ],
  };

  it('one row per batch, matched on the batch id; sends base units', () => {
    expect(billLotIds(bill)).toEqual(['l1', 'lx']);
    const rows = vendorReturnRows(bill, [lot({})]);
    expect(rows.map((r) => [r.key, r.max])).toEqual([
      ['l1', 4],
      ['lx', 0],
    ]);
    expect(vendorReturnRequest(bill, rows, { l1: 2, lx: 1 }, 'CREDIT', '')).toEqual({
      vendorPurchaseInvoiceId: 'vb1',
      paymentMethod: 'CREDIT',
      items: [{ inventoryId: 'l1', baseQuantityReturned: 24 }],
    });
  });

  it('count this bill: its batches once, and the bill fields for the correction', () => {
    const counted = countBillOf(bill, [lot({ costPrice: 9 })]);
    expect(counted.items.map((i) => i.id)).toEqual(['l1']);
    expect(lotAsItem(lot({})).id).toBe('l1');
    expect(correctionBillFields(counted)).toEqual({
      vendorPurchaseInvoiceId: 'vb1',
      invoiceNo: 'KT-9',
      vendorId: 'v1',
      vendorName: 'Karnataka Traders',
    });
  });
});

describe('sell estimates', () => {
  it('each state offers what the server allows', () => {
    expect(
      estimateActions({ estimateState: 'OPEN', billingMode: 'REGULAR', itemCount: 2 }),
    ).toEqual({ primary: 'lock', more: ['edit', 'convert', 'discard'] });
    expect(estimateActions({ estimateState: 'OPEN', billingMode: null, itemCount: 0 })).toEqual({
      primary: 'edit',
      more: ['discard'],
    });
    expect(
      estimateActions({ estimateState: 'LOCKED', billingMode: 'BASIC', itemCount: 2 }),
    ).toEqual({ primary: 'share', more: ['discard'] });
    expect(
      estimateActions({ estimateState: 'CONVERTED', billingMode: 'REGULAR', itemCount: 2 }),
    ).toEqual({ primary: 'share', more: [] });
    expect(
      estimateActions({ estimateState: 'DISCARDED', billingMode: 'REGULAR', itemCount: 2 }),
    ).toEqual({ primary: null, more: [] });
  });

  it('the editor store always opens the estimate and writes nothing', async () => {
    const store = estimateStore('e1');
    await expect(store.openBill('s1')).resolves.toBe('e1');
    await store.saveOpenBill('s1', null);
    await expect(store.openBill('s1')).resolves.toBe('e1');
    expect(sellTabBusy(null)).toBe(false);
    expect(sellTabBusy({ items: [] })).toBe(false);
    expect(sellTabBusy({ items: [{} as never] })).toBe(true);
  });
});

describe('pricing', () => {
  const access = (over: Partial<ShopAccess>): ShopAccess => ({
    role: 'CASHIER',
    owner: false,
    ...over,
  });
  const item = { pricingId: 'pr1', priceToRetail: 20, maximumRetailPrice: 25, costPrice: 14 };

  it('follows the server: owner all, FULL_EDIT all, PERMISSION_BASED the listed fields', () => {
    expect(grantedPriceFields(access({ owner: true }))).toEqual([
      'priceToRetail',
      'maximumRetailPrice',
      'costPrice',
    ]);
    expect(grantedPriceFields(access({}))).toEqual([]);
    const partial = access({
      productSearch: {
        canView: true,
        canEdit: true,
        editMode: 'PERMISSION_BASED',
        canEditAll: true,
        editableFields: ['priceToRetail', 'name'],
      },
    });
    expect(grantedPriceFields(partial)).toEqual(['priceToRetail']);
    expect(editablePriceFields(access({ owner: true }), { ...item, costPrice: undefined })).toEqual(
      ['priceToRetail', 'maximumRetailPrice'],
    );
    expect(editablePriceFields(access({ owner: true }), { ...item, pricingId: null })).toEqual([]);
  });

  it('sends only changed prices; refuses empty and malformed', () => {
    const form = { ...priceFormOf(item), priceToRetail: '22.50', costPrice: '14' };
    expect(priceChanges(item, form, ['priceToRetail', 'costPrice'])).toEqual({
      update: { priceToRetail: 22.5 },
      problems: {},
    });
    expect(
      priceChanges(item, { priceToRetail: '', maximumRetailPrice: '2.555' }, [
        'priceToRetail',
        'maximumRetailPrice',
      ]).problems,
    ).toEqual({ priceToRetail: 'missing', maximumRetailPrice: 'notNumber' });
    expect(sellPrice({ sellingPrice: 19, priceToRetail: 20 })).toBe(19);
    expect(sellPrice({ sellingPrice: null, priceToRetail: 20 })).toBe(20);
  });
});

import { describe, expect, it, vi } from 'vitest';

import type {
  CartLine,
  CartResponse,
  InventoryItem,
  LotDetail,
  ShopAccess,
  VendorBill,
} from '../../api/contracts';
import { amendFormOf, amendRequestFrom, changedFigures } from './amendView';
import {
  checkEstimate,
  defaultChoices,
  fixesFor,
  isEstimateOnly,
  linesOnBill,
  loadBillCheck,
  makeBill,
  pickBilledStock,
  unitsInStock,
} from './estimateBill';
import {
  gstChoices,
  gstTotalOf,
  mayEditField,
  removeRatePatch,
  taxChanges,
  taxFormOf,
  withoutRate,
  withRate,
} from './pricingView';
import {
  aboutCustomerReturn,
  aboutVendorReturn,
  customerReturnRequest,
  refundTender,
  returnableLines,
  vendorReturnRows,
} from './returnsView';

const line = (id: string, quantity: number, extra: Partial<CartLine> = {}): CartLine => ({
  inventoryId: id,
  sellableRef: `inventory:${id}`,
  name: id,
  quantity,
  saleUnit: 'PCS',
  priceToRetail: 55,
  maximumRetailPrice: 60,
  totalAmount: 55 * quantity,
  ...extra,
});

const lot = (id: string, extra: Partial<LotDetail> = {}): LotDetail => ({
  inventoryId: id,
  lotId: 'bill',
  name: id,
  barcode: `bar-${id}`,
  currentCount: 40,
  currentBaseCount: 40,
  priceToRetail: 55,
  maximumRetailPrice: 60,
  billingMode: 'REGULAR',
  sellRestriction: 'ANY',
  ...extra,
});

const item = (id: string, extra: Partial<InventoryItem> = {}): InventoryItem =>
  ({
    id,
    lotId: 'x',
    barcode: 'bar-jaggery',
    name: 'Jaggery',
    companyName: null,
    maximumRetailPrice: 60,
    priceToRetail: 56,
    currentCount: 40,
    billingMode: 'REGULAR',
    sellRestriction: 'ANY',
    ...extra,
  } as InventoryItem);

const estimate = (items: CartLine[], extra: Partial<CartResponse> = {}): CartResponse => ({
  purchaseId: 'e1',
  estimateNo: 'EST-1',
  estimateState: 'OPEN',
  documentType: 'ESTIMATE',
  status: 'CREATED',
  items,
  subTotal: 0,
  taxTotal: 0,
  grandTotal: 0,
  ...extra,
});

describe('estimate → GST bill: the check', () => {
  it('mirrors the server rule for estimate-only stock', () => {
    const basicLine = { billingMode: 'BASIC' as const };
    const regularLine = { billingMode: 'REGULAR' as const };
    expect(
      isEstimateOnly({ sellRestriction: 'ESTIMATE_ONLY', billingMode: 'REGULAR' }, regularLine),
    ).toBe(true);
    expect(isEstimateOnly({ sellRestriction: null, billingMode: 'BASIC' }, regularLine)).toBe(true);
    // A BASIC batch the shop has opened for any sale is not estimate-only.
    expect(isEstimateOnly({ sellRestriction: 'ANY', billingMode: 'BASIC' }, basicLine)).toBe(false);
    expect(isEstimateOnly({ sellRestriction: 'ANY', billingMode: 'REGULAR' }, regularLine)).toBe(
      false,
    );
    // Without the batch, the line's own mode decides.
    expect(isEstimateOnly(null, basicLine)).toBe(true);
    expect(isEstimateOnly(null, regularLine)).toBe(false);
  });

  it('a clear estimate has no problems', () => {
    const check = checkEstimate(
      estimate([line('a', 2), line('b', 3)]),
      [lot('a'), lot('b')],
      new Map(),
    );
    expect(check.clear).toBe(true);
    expect(check.needsNewBill).toBe(false);
    expect(defaultChoices(check)).toEqual({});
    expect(linesOnBill(check, {})).toBe(2);
  });

  it('flags estimate-only stock and short stock, each with its fixes', () => {
    const billed = item('billed');
    const check = checkEstimate(
      estimate([
        line('basic', 4, { billingMode: 'BASIC' }),
        line('short', 5),
        line('gone', 1),
        line('fine', 1),
      ]),
      [
        lot('basic', { billingMode: 'BASIC', sellRestriction: 'ESTIMATE_ONLY' }),
        lot('short', { currentBaseCount: 3, currentCount: 3 }),
        lot('gone', { currentBaseCount: 0, currentCount: 0 }),
        lot('fine'),
      ],
      new Map([[0, billed]]),
    );
    expect(check.clear).toBe(false);
    expect(check.needsNewBill).toBe(true);
    expect(check.lines.map((l) => l.problem)).toEqual(['estimateOnly', 'short', 'short', null]);
    expect(check.lines[1]?.available).toBe(3);
    expect(check.lines.map(fixesFor)).toEqual([['swap', 'drop'], ['reduce', 'drop'], ['drop'], []]);
    const choices = defaultChoices(check);
    expect(choices).toEqual({ 0: 'swap', 1: 'reduce', 2: 'drop' });
    expect(linesOnBill(check, choices)).toBe(3);
    expect(linesOnBill(check, { 0: 'drop', 1: 'drop', 2: 'drop' })).toBe(1);
  });

  it('estimate-only stock with no billed stock can only be left off', () => {
    const check = checkEstimate(
      estimate([line('basic', 4)]),
      [lot('basic', { billingMode: 'BASIC', sellRestriction: 'ESTIMATE_ONLY' })],
      new Map([[0, null]]),
    );
    expect(fixesFor(check.lines[0]!)).toEqual(['drop']);
    expect(linesOnBill(check, defaultChoices(check))).toBe(0);
  });

  it('stock is counted in the selling unit of the line', () => {
    expect(unitsInStock(lot('a', { currentBaseCount: 25 }), line('a', 1, { unitFactor: 10 }))).toBe(
      2,
    );
    expect(unitsInStock(lot('a', { currentBaseCount: null, currentCount: 7 }), line('a', 1))).toBe(
      7,
    );
  });

  it('picks billed stock of the same barcode with enough for the line', () => {
    const l = line('basic', 4);
    const own = lot('basic', { barcode: 'bar-jaggery', name: 'Jaggery' });
    const found = [
      item('basic', { billingMode: 'BASIC', sellRestriction: 'ESTIMATE_ONLY' }),
      item('other-basic', { billingMode: 'BASIC' }),
      item('too-few', { currentCount: 2 }),
      item('other-product', { barcode: 'bar-sugar' }),
      item('small', { currentCount: 10 }),
      item('big', { currentCount: 40 }),
    ];
    expect(pickBilledStock(l, own, found)?.id).toBe('big');
    expect(pickBilledStock(l, own, found.slice(0, 4))).toBeNull();
    // No barcode on the batch: the name decides.
    expect(
      pickBilledStock(l, { barcode: null, name: 'jaggery' }, [item('n1', { barcode: null })])?.id,
    ).toBe('n1');
  });

  it('loads the estimate, its batches and billed stock for estimate-only lines only', async () => {
    const client = {
      sellEstimate: vi.fn(async () => estimate([line('basic', 4), line('fine', 1)])),
      lotsByIds: vi.fn(async () => [
        lot('basic', {
          billingMode: 'BASIC',
          sellRestriction: 'ESTIMATE_ONLY',
          barcode: 'bar-jaggery',
        }),
        lot('fine'),
      ]),
      search: vi.fn(async () => ({
        data: [item('billed')],
        page: { page: 0, size: 20, totalItems: 1, totalPages: 1 },
      })),
    };
    const { check } = await loadBillCheck(client, 'e1');
    expect(client.lotsByIds).toHaveBeenCalledWith(['basic', 'fine']);
    expect(client.search).toHaveBeenCalledTimes(1);
    expect(client.search).toHaveBeenCalledWith('bar-jaggery', 'scan-sell');
    expect(check.lines[0]?.billed?.id).toBe('billed');
  });
});

describe('estimate → GST bill: making the bill', () => {
  function fakeClient() {
    return {
      sellEstimate: vi.fn(),
      lotsByIds: vi.fn(),
      search: vi.fn(),
      convertSellEstimate: vi.fn(async () => ({
        estimateId: 'e1',
        estimateNo: 'EST-1',
        salePurchaseId: 's1',
      })),
      createBill: vi.fn(async () => estimate([], { purchaseId: 'n1', documentType: 'SALE' })),
      changeBill: vi.fn(async () => estimate([])),
      setBillCharges: vi.fn(async () => estimate([])),
      discardBill: vi.fn(async () => undefined),
    };
  }

  it('a clear estimate is converted by the server, with no lock and nothing else', async () => {
    const client = fakeClient();
    const est = estimate([line('a', 2)]);
    const check = checkEstimate(est, [lot('a')], new Map());
    await expect(makeBill(client, est, check, {}, 'grocery')).resolves.toBe('s1');
    expect(client.convertSellEstimate).toHaveBeenCalledWith('e1');
    expect(client.changeBill).not.toHaveBeenCalled();
    expect(client.createBill).not.toHaveBeenCalled();
  });

  it('short stock is cut down on the new bill right after converting', async () => {
    const client = fakeClient();
    const est = estimate([line('short', 5), line('gone', 2), line('fine', 1)]);
    const check = checkEstimate(
      est,
      [lot('short', { currentBaseCount: 3 }), lot('gone', { currentBaseCount: 0 }), lot('fine')],
      new Map(),
    );
    await makeBill(client, est, check, defaultChoices(check), 'grocery');
    expect(client.changeBill).toHaveBeenCalledWith({
      businessType: 'grocery',
      purchaseId: 's1',
      items: [
        { id: 'short', quantity: -2 },
        { id: 'gone', quantity: -2 },
      ],
    });
  });

  it('estimate-only stock: a new bill from billed stock, with the customer and charges', async () => {
    const client = fakeClient();
    const est = estimate(
      [
        line('basic', 4, { billingMode: 'BASIC' }),
        line('fine', 2, { priceToRetail: 50, saleAdditionalDiscount: 5 }),
        line('nobill', 1, { billingMode: 'BASIC' }),
      ],
      {
        customerId: 'c1',
        customerName: 'Ramesh Kirana',
        customerPhone: '9845011223',
        deliveryCharge: 40,
      },
    );
    const check = checkEstimate(
      est,
      [
        lot('basic', { billingMode: 'BASIC', sellRestriction: 'ESTIMATE_ONLY' }),
        lot('fine'),
        lot('nobill', { billingMode: 'BASIC', sellRestriction: 'ESTIMATE_ONLY' }),
      ],
      new Map([
        [0, item('billed')],
        [2, null],
      ]),
    );
    await expect(makeBill(client, est, check, defaultChoices(check), 'grocery')).resolves.toBe(
      'n1',
    );
    // The server would refuse convert: it is never asked.
    expect(client.convertSellEstimate).not.toHaveBeenCalled();
    expect(client.changeBill).toHaveBeenNthCalledWith(1, {
      businessType: 'grocery',
      purchaseId: 'n1',
      items: [
        { id: 'billed', quantity: 4 },
        { id: 'fine', quantity: 2 },
      ],
      customerId: 'c1',
      customerName: 'Ramesh Kirana',
      customerPhone: '9845011223',
    });
    // The kept batch carries its own price and discount; the swapped one takes the billed batch's.
    expect(client.changeBill).toHaveBeenNthCalledWith(2, {
      businessType: 'grocery',
      purchaseId: 'n1',
      items: [{ id: 'fine', unit: 'PCS', priceToRetail: 50, saleAdditionalDiscount: 5 }],
    });
    expect(client.setBillCharges).toHaveBeenCalledWith({ purchaseId: 'n1', deliveryCharge: 40 });
  });

  it('a new bill that cannot be filled is discarded again', async () => {
    const client = fakeClient();
    client.changeBill.mockRejectedValueOnce(new Error('Insufficient stock'));
    const est = estimate([line('basic', 4)]);
    const check = checkEstimate(
      est,
      [lot('basic', { billingMode: 'BASIC', sellRestriction: 'ESTIMATE_ONLY' })],
      new Map([[0, item('billed')]]),
    );
    await expect(makeBill(client, est, check, defaultChoices(check), 'grocery')).rejects.toThrow(
      'Insufficient stock',
    );
    expect(client.discardBill).toHaveBeenCalledWith('n1');
  });
});

describe('pricing: GST, discount and rates', () => {
  const owner: ShopAccess = { role: 'OWNER', owner: true } as ShopAccess;
  const limited = {
    role: 'CASHIER',
    owner: false,
    productSearch: {
      canView: true,
      canEdit: true,
      editMode: 'PERMISSION_BASED',
      canEditAll: false,
      editableFields: ['priceToRetail', 'rates'],
    },
  } as ShopAccess;

  it('gates each field the way the server does', () => {
    expect(mayEditField(owner, 'sgst')).toBe(true);
    expect(mayEditField(limited, 'rates')).toBe(true);
    expect(mayEditField(limited, 'sgst')).toBe(false);
    expect(mayEditField(null, 'rates')).toBe(false);
    expect(mayEditField({ role: 'CASHIER', owner: false } as ShopAccess, 'rates')).toBe(false);
  });

  it('reads the total GST and offers the batch own rate among the chips', () => {
    expect(gstTotalOf({ sgst: '9', cgst: '9' })).toBe(18);
    expect(gstTotalOf({ sgst: '2.5', cgst: '2.5' })).toBe(5);
    expect(gstTotalOf({ sgst: null, cgst: null })).toBeNull();
    expect(gstChoices({ sgst: '9', cgst: '9' })).toEqual([0, 5, 12, 18, 28]);
    expect(gstChoices({ sgst: '1.5', cgst: '1.5' })).toEqual([0, 3, 5, 12, 18, 28]);
  });

  it('sends a new GST rate as two halves and only what changed', () => {
    const batch = { sgst: '9', cgst: '9', saleAdditionalDiscount: null };
    const may = { gst: true, discount: true };
    expect(taxChanges(batch, taxFormOf(batch), may)).toEqual({ update: {}, problems: {} });
    expect(taxChanges(batch, { gst: 5, discount: '' }, may).update).toEqual({
      sgst: '2.5',
      cgst: '2.5',
    });
    expect(taxChanges(batch, { gst: 18, discount: '10' }, may).update).toEqual({
      saleAdditionalDiscount: 10,
    });
    expect(taxChanges(batch, { gst: 18, discount: '140' }, may).problems).toEqual({
      discount: true,
    });
    // What the user may not edit is never sent.
    expect(
      taxChanges(batch, { gst: 5, discount: '10' }, { gst: false, discount: false }).update,
    ).toEqual({});
  });

  it('an emptied discount is cleared, not sent as zero', () => {
    const batch = { sgst: '9', cgst: '9', saleAdditionalDiscount: 5 };
    expect(taxFormOf(batch)).toEqual({ gst: 18, discount: '5' });
    expect(
      taxChanges(batch, { gst: 18, discount: '' }, { gst: true, discount: true }).update,
    ).toEqual({
      clearFields: ['saleAdditionalDiscount'],
    });
  });

  it('adds, changes and removes a hand-typed rate, keeping rule rates as they are', () => {
    const rule = { name: 'Dealer', price: 24, base: 'priceToRetail', termsText: 'PTR − 8%' };
    const rates = [{ name: 'Wholesale', price: 25, manual: true }, rule];
    expect(withRate(rates, null, ' Retail ', '27.5').rates).toEqual([
      { name: 'Wholesale', price: 25 },
      rule,
      { name: 'Retail', price: 27.5 },
    ]);
    expect(withRate(rates, 0, 'Wholesale', '26').rates?.[0]).toEqual({
      name: 'Wholesale',
      price: 26,
    });
    expect(withRate(rates, null, 'wholesale', '26').problems).toEqual({ nameTaken: true });
    expect(withRate(rates, null, 'MRP', '26').problems).toEqual({ name: true });
    expect(withRate(rates, null, '', 'x').problems).toEqual({ name: true, price: true });
    expect(withoutRate(rates, 0)).toEqual([rule]);
    // Removing the rate bills use sends bills back to the selling price in the same request.
    expect(removeRatePatch({ rates, defaultRate: 'Wholesale' }, 0)).toEqual({
      rates: [rule],
      defaultRate: 'priceToRetail',
    });
    expect(removeRatePatch({ rates, defaultRate: 'priceToRetail' }, 0)).toEqual({ rates: [rule] });
    // The server reads an empty list as nothing sent: the default rate goes with it.
    expect(
      removeRatePatch({ rates: [{ name: 'Wholesale', price: 25 }], defaultRate: null }, 0),
    ).toEqual({ rates: [], defaultRate: 'priceToRetail' });
  });
});

describe('correcting a purchase bill', () => {
  const bill = {
    shippingCharge: 50,
    otherCharges: null,
    overallDiscount: null,
    roundOff: -0.4,
  } as VendorBill;

  it('sends only what changed, with the reason', () => {
    const form = amendFormOf(bill);
    expect(form).toEqual({
      shippingCharge: '50',
      otherCharges: '',
      overallDiscount: '',
      roundOff: '-0.4',
      reason: '',
    });
    expect(
      amendRequestFrom(bill, { ...form, shippingCharge: '80', reason: ' As on the bill ' }),
    ).toEqual({
      request: { shippingCharge: 80, reason: 'As on the bill' },
      problems: {},
    });
    // An emptied box takes the charge off.
    expect(amendRequestFrom(bill, { ...form, shippingCharge: '', reason: 'x' }).request).toEqual({
      shippingCharge: 0,
      reason: 'x',
    });
    expect(amendRequestFrom(bill, { ...form, roundOff: '0.25', reason: 'x' }).request).toEqual({
      roundOff: 0.25,
      reason: 'x',
    });
  });

  it('asks for a reason and for a change', () => {
    const form = amendFormOf(bill);
    expect(amendRequestFrom(bill, { ...form, shippingCharge: '80' }).problems).toEqual({
      reason: true,
    });
    expect(amendRequestFrom(bill, { ...form, reason: 'x' }).problems).toEqual({ nothing: true });
    expect(
      amendRequestFrom(bill, { ...form, overallDiscount: '-5', reason: 'x' }).problems,
    ).toEqual({
      overallDiscount: true,
    });
  });

  it('shows the figures the server says change, total last', () => {
    const figures = {
      lineSubTotal: 460,
      taxTotal: 20,
      shippingCharge: 50,
      otherCharges: 0,
      overallDiscount: 0,
      roundOff: 0,
      invoiceTotal: 530,
    };
    expect(
      changedFigures({
        saved: figures,
        corrected: { ...figures, shippingCharge: 80, invoiceTotal: 560 },
        changedFields: ['invoiceTotal', 'shippingCharge'],
      }),
    ).toEqual([
      { key: 'shippingCharge', before: 50, after: 80 },
      { key: 'invoiceTotal', before: 530, after: 560 },
    ]);
  });
});

describe('a refund over two ways', () => {
  const sale = {
    purchaseId: 'p1',
    items: [
      {
        inventoryId: 'l1',
        name: 'Maggi',
        quantity: 3,
        priceToRetail: 14,
        maximumRetailPrice: 14,
        totalAmount: 42,
      },
    ],
  };

  it('is about the line share of what the server billed', () => {
    const lines = returnableLines(sale, []);
    const key = lines[0]!.key;
    expect(aboutCustomerReturn(lines, { [key]: 2 })).toBe(28);
    expect(aboutCustomerReturn(lines, {})).toBe(0);
  });

  it('one way sends only the method; two ways send the amounts and the split method', () => {
    expect(refundTender('CASH', { second: null, firstText: '' }, 28)).toEqual({
      paymentMethod: 'CASH',
    });
    expect(refundTender('CASH', { second: 'CREDIT', firstText: '10' }, 28)).toEqual({
      paymentMethod: 'CREDIT_CASH',
      amounts: { cashAmount: 10, onlineAmount: 0, creditAmount: 18 },
    });
    expect(refundTender('CASH', { second: 'ONLINE', firstText: '28' }, 28)).toBeNull();
    const lines = returnableLines(sale, []);
    const tender = refundTender('ONLINE', { second: 'CASH', firstText: '20' }, 28)!;
    expect(
      customerReturnRequest(sale, lines, { [lines[0]!.key]: 2 }, 'ONLINE', '', tender),
    ).toEqual({
      purchaseId: 'p1',
      paymentMethod: 'CASH_ONLINE',
      cashAmount: 8,
      onlineAmount: 20,
      creditAmount: 0,
      items: [{ inventoryId: 'l1', quantity: 2 }],
    });
  });

  it('a supplier return is about the cost with the batch GST', () => {
    const rows = vendorReturnRows(
      {
        lines: [
          {
            lineIndex: 0,
            name: 'Maggi',
            barcode: null,
            count: 4,
            costPrice: 10,
            inventoryId: 'l1',
          },
        ],
      },
      [
        lot('l1', {
          inventoryId: 'l1',
          currentCount: 4,
          currentBaseCount: 4,
          costPrice: 10,
          sgst: '9',
          cgst: '9',
        }),
      ],
    );
    expect(aboutVendorReturn(rows, { l1: 2 })).toBe(23.6);
  });
});

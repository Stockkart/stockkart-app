import type { SchemaField } from '@stockkart/shop-rules';
import { describe, expect, it } from 'vitest';

import type { PurchasePreview, Vendor } from '../../api/contracts';
import {
  draftProblems,
  draftToBulk,
  draftToEstimate,
  draftToPreview,
  emptyDraft,
  emptyLine,
  estimateToDraft,
  halfRate,
  isBlankLine,
  itemToLine,
  lastInventoryPatch,
  lineAmounts,
  linePreviewRequest,
  lineProblems,
  lineToItem,
  parsedToLines,
  previewLineKeys,
  problemsInMore,
  removeLine,
  restoreLine,
  suggestionPatch,
  totalRate,
  type DraftContext,
  type DraftLine,
  type StockDraft,
} from './stockDraft';

const UNITS = [
  {
    uqc: 'PCS',
    label: 'PIECES',
    sellUnitRule: 'FRACTIONAL_BASE',
    defaultPackUqc: 'BOX',
    allowsUnitsPerPack: true,
  },
];
const BATCH: SchemaField = {
  key: 'batchNo',
  type: 'string',
  storage: 'extension',
  showIn: ['registration'],
};
const EXPIRY: SchemaField = {
  key: 'expiryDate',
  type: 'date',
  storage: 'extension',
  showIn: ['registration'],
  validation: { notPastOnCreate: true },
};
const SELL_DIRECT: SchemaField = {
  key: 'sellDirect',
  type: 'enum',
  storage: 'extension',
  required: true,
  values: ['no', 'yes'],
};

const RETAIL: DraftContext = {
  pricing: 'retail',
  fields: [],
  units: UNITS,
  businessType: 'GROCERY',
  today: '2026-12-31',
};
const MEDICAL: DraftContext = {
  ...RETAIL,
  pricing: 'full',
  fields: [BATCH, EXPIRY],
  businessType: 'MEDICAL',
};
const VENDOR: Vendor = { vendorId: 'v1', name: 'Karnataka Traders' };
const PREVIEW: PurchasePreview = {
  lineSubTotal: 200,
  taxTotal: 10,
  invoiceTotal: 260,
  taxTreatmentConflict: null,
};

const line = (over: Partial<DraftLine> = {}): DraftLine => ({
  ...emptyLine(),
  key: 'k1',
  name: 'Maggi',
  count: '10',
  cost: '20',
  selling: '25',
  hsn: '1902',
  gstRate: '5',
  ...over,
});

const draft = (over: Partial<StockDraft> = {}): StockDraft => ({
  ...emptyDraft('bill', '2026-12-31'),
  vendor: VENDOR,
  lines: [line()],
  ...over,
});

describe('lineToItem', () => {
  it('a retail line: cost and selling, PTR 0, GST split in halves, upper-cased vertical', () => {
    expect(
      lineToItem(line({ mrp: '30', barcode: ' 890 ', companyName: 'Nestle' }), RETAIL),
    ).toEqual({
      name: 'Maggi',
      count: 10,
      businessType: 'GROCERY',
      barcode: '890',
      companyName: 'Nestle',
      baseUnit: 'PCS',
      costPrice: 20,
      sellingPrice: 25,
      priceToRetail: 0,
      maximumRetailPrice: 30,
      billingMode: 'REGULAR',
      hsn: '1902',
      sgst: '2.5',
      cgst: '2.5',
    });
  });

  it('a pharmacy line: PTS, PTR and MRP; batch and expiry in verticalFields', () => {
    const item = lineToItem(
      line({ ptr: '23', mrp: '30', vertical: { batchNo: 'B12', expiryDate: '2027-03-31' } }),
      MEDICAL,
      {
        purchaseDate: '2026-12-30',
      },
    );
    expect(item).toMatchObject({
      costPrice: 20,
      priceToRetail: 23,
      maximumRetailPrice: 30,
      businessType: 'MEDICAL',
    });
    expect(item.verticalFields).toEqual({ batchNo: 'B12', expiryDate: '2027-03-31T00:00:00Z' });
    expect(item.purchaseDate).toBe('2026-12-30T00:00:00Z');
    expect(item.sellingPrice).toBeUndefined();
  });

  it('a cafe line sends sell-as-is as a boolean', () => {
    const cafe = { ...RETAIL, pricing: 'simple' as const, fields: [SELL_DIRECT] };
    const item = lineToItem({ ...line(), ...{ vertical: { sellDirect: 'no' } } }, cafe);
    expect(item.verticalFields).toEqual({ sellDirect: false });
    expect(emptyLine([SELL_DIRECT]).vertical).toEqual({ sellDirect: 'no' });
  });

  it('an estimate line without GST is BASIC and carries no GST or HSN', () => {
    const item = lineToItem(line(), RETAIL, { basic: true });
    expect(item.billingMode).toBe('BASIC');
    expect(item.sgst).toBeUndefined();
    expect(item.hsn).toBeUndefined();
  });

  it('a pack of 1 is not sent', () => {
    expect(lineToItem(line({ unitsPerPack: '1' }), RETAIL).unitsPerPack).toBeUndefined();
    expect(lineToItem(line({ unitsPerPack: '12' }), RETAIL).unitsPerPack).toBe(12);
  });

  it('GST halves and totals', () => {
    expect(halfRate('18')).toBe('9');
    expect(halfRate('5')).toBe('2.5');
    expect(halfRate('')).toBe('');
    expect(totalRate('9', '9')).toBe('18');
    expect(totalRate('2.5%', '2.5')).toBe('5');
    expect(totalRate(null, undefined)).toBe('');
  });
});

describe('the whole entry', () => {
  it('a complete bill has no problems and sends the preview totals and what is paid now', () => {
    const d = draft({ payment: 'PART_CASH', partPaid: '100', invoiceNo: ' B-7 ' });
    expect(draftProblems(d, RETAIL, PREVIEW)).toEqual([]);
    const bulk = draftToBulk(d, RETAIL, PREVIEW);
    expect(bulk.vendorId).toBe('v1');
    expect(bulk.vendorPurchaseInvoice).toEqual({
      invoiceNo: 'B-7',
      invoiceDate: '2026-12-31T00:00:00Z',
      lineSubTotal: 200,
      taxTotal: 10,
      invoiceTotal: 260,
      paymentMethod: 'CREDIT_CASH',
      paidAmount: 100,
    });
    expect(bulk.items[0].purchaseDate).toBe('2026-12-31T00:00:00Z');
  });

  it('lists what is missing', () => {
    const codes = (d: StockDraft, p: PurchasePreview | null = PREVIEW) =>
      draftProblems(d, RETAIL, p).map((x) => x.code);
    expect(codes(draft({ vendor: null }))).toEqual(['draft.vendorRequired']);
    expect(codes(draft({ lines: [] }), null)).toEqual(['draft.noLines']);
    expect(codes(draft({ invoiceDate: '2026-11-01' }))).toEqual(['draft.dateWindow']);
    expect(codes(draft({ shipping: '50' }))).toEqual(['draft.headerWithoutInvoice']);
    expect(codes(draft({ lines: [line({ cost: '' })] }))).toEqual(['draft.lineProblems']);
    expect(codes(draft(), null)).toEqual(['draft.previewMissing']);
    expect(codes(draft(), { ...PREVIEW, taxTreatmentConflict: 'Lines say GST included' })).toEqual([
      'draft.confirmConflict',
    ]);
    expect(codes(draft({ payment: 'PART_CASH', partPaid: '' }))).toEqual(['payment.partAmount']);
  });

  it('charges go to the preview and the bill only with a GST choice when there is an amount', () => {
    const d = draft({
      invoiceNo: 'B',
      shipping: '50',
      shippingGst: { mode: 'FIXED', ratePct: 18 },
      otherGst: { mode: 'NONE' },
    });
    const preview = draftToPreview(d, RETAIL);
    expect(preview).toMatchObject({
      vendorId: 'v1',
      shippingCharge: 50,
      shippingGst: { mode: 'FIXED', ratePct: 18 },
    });
    expect(preview).not.toHaveProperty('otherChargesGst');
  });

  it('the preview waits for a line with a name and a quantity', () => {
    expect(draftToPreview(draft({ lines: [line({ count: '' })] }), RETAIL)).toBeNull();
    expect(
      draftToPreview(draft({ lines: [line(), line({ key: 'k2', name: '' })] }), RETAIL)?.items,
    ).toHaveLength(1);
  });

  it('an estimate body carries the lines, vendor and bill number', () => {
    const body = draftToEstimate(
      { ...draft(), mode: 'estimate', withGst: false, invoiceNo: 'E-1' },
      RETAIL,
      null,
    );
    expect(body).toMatchObject({
      vendorId: 'v1',
      vendorInvoiceNo: 'E-1',
      vendorInvoiceDate: '2026-12-31T00:00:00Z',
    });
    expect(body.lines[0].billingMode).toBe('BASIC');
    expect(body).not.toHaveProperty('invoiceTotal');
  });
});

describe('filling lines', () => {
  it('scanned rows are added as lines (with names only), and a retail row takes MRP as selling', () => {
    const lines = parsedToLines(
      {
        totalItems: 2,
        items: [
          {
            name: 'Dolo 650',
            count: 10,
            costPrice: 25,
            maximumRetailPrice: 33,
            hsn: '3004',
            sgst: '6',
            cgst: '6',
            unitConversions: { factor: 15 },
          },
          { name: '  ', count: 1 },
        ],
      },
      RETAIL,
    );
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      name: 'Dolo 650',
      count: '10',
      cost: '25',
      selling: '33',
      mrp: '33',
      hsn: '3004',
      gstRate: '12',
      unitsPerPack: '15',
    });
  });

  it('an estimate line comes back with its batch and expiry', () => {
    const back = itemToLine(
      {
        name: 'Dolo',
        count: 5,
        verticalFields: { batchNo: 'B1', expiryDate: '2027-01-31T00:00:00Z' },
      },
      MEDICAL,
    );
    expect(back.vertical).toEqual({ batchNo: 'B1', expiryDate: '2027-01-31' });
  });

  it('an estimate opens as a draft, with GST when any line has it', () => {
    const d = estimateToDraft(
      {
        id: 'e1',
        estimateNo: 'EST-1',
        state: 'OPEN',
        vendorInvoiceNo: 'X',
        vendorInvoiceDate: '2026-12-20T00:00:00Z',
        lines: [{ name: 'A', count: 1, sgst: '9', cgst: '9' }],
      },
      VENDOR,
      'estimate',
      RETAIL,
    );
    expect(d).toMatchObject({
      mode: 'estimate',
      estimateId: 'e1',
      estimateNo: 'EST-1',
      invoiceNo: 'X',
      invoiceDate: '2026-12-20',
      withGst: true,
      vendor: VENDOR,
    });
  });

  it('a catalog pick links the product; its last batch fills only empty fields and never the count', () => {
    const l = {
      ...line({ cost: '', selling: '', gstRate: '', hsn: '' }),
      ...suggestionPatch({
        id: 'p1',
        name: 'Maggi 70g',
        hsn: '1902',
        unitConversions: { factor: 12 },
      }),
    };
    expect(l).toMatchObject({
      productId: 'p1',
      name: 'Maggi 70g',
      unitsPerPack: '12',
      hsn: '1902',
    });
    const patch = lastInventoryPatch(
      { costPrice: 11, sellingPrice: 14, cgst: '2.5', sgst: '2.5', location: 'R2' },
      l,
    );
    expect(patch).toMatchObject({ cost: '11', selling: '14', gstRate: '5', location: 'R2' });
    expect(patch).not.toHaveProperty('count');
    expect(lastInventoryPatch({ costPrice: 11 }, line()).cost).toBe('20');
  });
});

describe('the redesigned screens', () => {
  it("matches the server's per-line amounts to lines by key, only when the counts agree", () => {
    const d = draft({ lines: [line(), line({ key: 'k2', count: '' }), line({ key: 'k3' })] });
    // The line without a quantity is not sent, so it gets no amount.
    expect(previewLineKeys(d)).toEqual(['k1', 'k3']);
    const preview: PurchasePreview = {
      ...PREVIEW,
      lines: [
        { taxable: 200, tax: 10 },
        { taxable: 50, tax: 0 },
      ],
    };
    expect(lineAmounts(['k1', 'k3'], preview)).toEqual({
      k1: { taxable: 200, tax: 10 },
      k3: { taxable: 50, tax: 0 },
    });
    expect(lineAmounts(['k1'], preview)).toEqual({});
    expect(lineAmounts(['k1', 'k3'], PREVIEW)).toEqual({});
    expect(lineAmounts(['k1'], null)).toEqual({});
  });

  it('asks the server for one line alone: the vendor and GST choice, no charges', () => {
    const d = draft({ shipping: '120', discount: '50', taxTreatment: 'INCLUSIVE' });
    const request = linePreviewRequest(d, line({ key: 'k9', count: '3' }), RETAIL);
    expect(request?.items).toHaveLength(1);
    expect(request?.items[0].count).toBe(3);
    expect(request).toMatchObject({ vendorId: 'v1', taxTreatment: 'INCLUSIVE' });
    expect(request).not.toHaveProperty('shippingCharge');
    expect(request).not.toHaveProperty('overallDiscount');
    expect(linePreviewRequest(d, line({ count: '' }), RETAIL)).toBeNull();
  });

  it('knows a line nothing was typed on', () => {
    expect(isBlankLine(emptyLine())).toBe(true);
    expect(isBlankLine(emptyLine([SELL_DIRECT]), [SELL_DIRECT])).toBe(true);
    expect(isBlankLine({ ...emptyLine(), count: '2' })).toBe(false);
    expect(isBlankLine({ ...emptyLine(), productId: 'p1' })).toBe(false);
    expect(isBlankLine({ ...emptyLine(), vertical: { batchNo: 'B1' } })).toBe(false);
    expect(
      isBlankLine({ ...emptyLine([SELL_DIRECT]), vertical: { sellDirect: 'yes' } }, [SELL_DIRECT]),
    ).toBe(false);
  });

  it('removes a line and puts it back where it was', () => {
    const d = draft({ lines: [line(), line({ key: 'k2' }), line({ key: 'k3' })] });
    const { draft: after, removed } = removeLine(d, 'k2');
    expect(after.lines.map((l) => l.key)).toEqual(['k1', 'k3']);
    if (!removed) throw new Error('nothing removed');
    expect(removed.index).toBe(1);
    expect(restoreLine(after, removed).lines.map((l) => l.key)).toEqual(['k1', 'k2', 'k3']);
    // Putting it back twice, or after the entry got shorter, is safe.
    expect(restoreLine(d, removed)).toBe(d);
    expect(restoreLine({ ...after, lines: [] }, removed).lines.map((l) => l.key)).toEqual(['k2']);
    expect(removeLine(d, 'nope')).toEqual({ draft: d, removed: null });
  });

  it('tells which problems sit under More details', () => {
    const fields = (l: DraftLine, ctx: DraftContext) =>
      problemsInMore(lineProblems(l, ctx), ctx.pricing).map((p) => p.field);
    expect(fields(line({ hsn: '', count: '', cost: '', gstRate: '' }), RETAIL)).toEqual(['hsn']);
    expect(fields(line(), RETAIL)).toEqual([]);
    const required: DraftContext = { ...MEDICAL, fields: [{ ...BATCH, required: true }] };
    // A pharmacy's MRP is on the main form; its required batch is under More details.
    expect(fields(line({ ptr: '', mrp: '' }), required)).toEqual(['batchNo']);
  });
});

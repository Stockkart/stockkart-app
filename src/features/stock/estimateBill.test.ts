import { describe, expect, it } from 'vitest';

import type { PurchasePreview } from '../../api/contracts';
import { UNITS } from '../../../test-support/screen-harness';
import {
  asBillDraft,
  billCheck,
  fillFromLastPurchase,
  linesToAsk,
  productsToLookUp,
  setGstWhereEmpty,
  tapCount,
} from './estimateBill';
import { emptyDraft, emptyLine, type DraftContext, type StockDraft } from './stockDraft';

const CTX: DraftContext = {
  pricing: 'retail',
  fields: [],
  units: UNITS,
  businessType: 'GROCERY',
  today: '2026-12-31',
};

const PREVIEW: PurchasePreview = {
  lineSubTotal: 200,
  taxTotal: 10,
  invoiceTotal: 210,
  totalQuantity: 10,
};

const line = (over: Partial<ReturnType<typeof emptyLine>> = {}) => ({
  ...emptyLine(),
  key: 'k1',
  name: 'Maggi',
  count: '10',
  cost: '20',
  selling: '25',
  ...over,
});

const draft = (over: Partial<StockDraft> = {}): StockDraft => ({
  ...emptyDraft('bill', '2026-12-31'),
  estimateId: 'e1',
  estimateNo: 'EST-1',
  lines: [line()],
  ...over,
});

describe('billCheck', () => {
  it('an estimate without GST needs the vendor and each product HSN and GST, nothing else', () => {
    const check = billCheck(draft(), CTX, PREVIEW);
    expect(check.vendorMissing).toBe(true);
    expect(check.lines).toHaveLength(1);
    expect(check.lines[0].hsn?.code).toBe('item.hsnRequired');
    expect(check.lines[0].gst?.code).toBe('item.gstRequired');
    expect(check.lines[0].others).toEqual([]);
    expect(check.missing).toBe(2);
    expect(check.ready).toBe(false);
    expect(linesToAsk(check)).toEqual(['k1']);
  });

  it('is ready once the vendor, HSN and GST are there and the server has answered', () => {
    const full = draft({
      vendor: { vendorId: 'v1', name: 'Karnataka Traders' },
      lines: [line({ hsn: '1902', gstRate: '5' })],
    });
    expect(billCheck(full, CTX, PREVIEW)).toMatchObject({ missing: 0, ready: true });
    // No total yet: not ready, but nothing is "missing" for the user to fill.
    expect(billCheck(full, CTX, null)).toMatchObject({ missing: 0, ready: false });
  });

  it('a missing price is not fixed in place: it is listed for the product screen', () => {
    const check = billCheck(
      draft({ lines: [line({ hsn: '1902', gstRate: '5', cost: '' })] }),
      CTX,
      PREVIEW,
    );
    expect(check.lines[0].hsn).toBeNull();
    expect(check.lines[0].others.map((p) => p.code)).toEqual(['item.costPositive']);
    expect(linesToAsk(check)).toEqual([]);
  });

  it('checks an estimate that was typed without GST as a bill with GST', () => {
    const estimate = { ...draft(), mode: 'estimate' as const, withGst: false };
    expect(billCheck(estimate, CTX, PREVIEW).lines[0].gst).not.toBeNull();
  });

  it('a part payment more than the bill is a bill problem', () => {
    const check = billCheck(
      draft({
        vendor: { vendorId: 'v1', name: 'KT' },
        lines: [line({ hsn: '1902', gstRate: '5' })],
        payment: 'PART_CASH',
        partPaid: '900',
      }),
      CTX,
      PREVIEW,
    );
    expect(check.rest.map((p) => p.code)).toEqual(['payment.partTooMuch']);
    expect(check.ready).toBe(false);
  });
});

describe('filling from the last purchase', () => {
  it('asks only for catalog products that lack HSN or GST', () => {
    const d = draft({
      lines: [
        line({ key: 'a', productId: 'p1' }),
        line({ key: 'b', productId: 'p2', hsn: '1902', gstRate: '5' }),
        line({ key: 'c' }),
        line({ key: 'd', productId: 'p1' }),
      ],
    });
    expect(productsToLookUp(d)).toEqual(['p1']);
  });

  it('fills empty HSN and GST only, never a price or what was typed', () => {
    const d = draft({
      lines: [
        line({ key: 'a', productId: 'p1' }),
        line({ key: 'b', productId: 'p2', hsn: '2106' }),
        line({ key: 'c', productId: 'p3' }),
      ],
    });
    const result = fillFromLastPurchase(d, {
      p1: { hsn: '1902', cgst: '2.5', sgst: '2.5', costPrice: 99 },
      p2: { hsn: '9999', cgst: '9', sgst: '9' },
      p3: null,
    });
    expect(result.filled).toEqual(['a', 'b']);
    expect(result.draft.lines[0]).toMatchObject({ hsn: '1902', gstRate: '5', cost: '20' });
    expect(result.draft.lines[1]).toMatchObject({ hsn: '2106', gstRate: '18' });
    expect(result.draft.lines[2]).toMatchObject({ hsn: '', gstRate: '' });
  });

  it('returns the same draft when nothing could be filled', () => {
    const d = draft();
    expect(fillFromLastPurchase(d, {}).draft).toBe(d);
  });
});

describe('helpers', () => {
  it('"Same GST for all" sets the rate on the named lines only', () => {
    const d = draft({ lines: [line({ key: 'a' }), line({ key: 'b', gstRate: '5' })] });
    expect(setGstWhereEmpty(d, '18', ['a']).lines.map((l) => l.gstRate)).toEqual(['18', '5']);
  });

  it('an estimate handed to the check becomes a bill that remembers its estimate', () => {
    const estimate = { ...emptyDraft('estimate', '2026-12-31'), confirmConflict: true };
    expect(asBillDraft(estimate, { id: 'e9', estimateNo: 'EST-9' })).toMatchObject({
      mode: 'bill',
      withGst: true,
      estimateId: 'e9',
      estimateNo: 'EST-9',
      confirmConflict: false,
    });
  });

  it('counts the taps before and after for the write-up', () => {
    expect(tapCount(3)).toEqual({ before: 22, after: 7 });
  });
});

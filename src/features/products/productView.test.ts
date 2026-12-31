import { describe, expect, it } from 'vitest';

import type { InventoryItem } from '../../api/contracts';
import {
  batchRowLabel,
  batchRowLine,
  detailSections,
  gstRate,
  lowStock,
  outOfStock,
  rowLine,
  rowMrp,
  shortDate,
  stockLine,
  stockWords,
} from './productView';

const MAGGI: InventoryItem = {
  id: 'i1',
  lotId: 'LOT-1',
  barcode: '8901058851434',
  name: 'Maggi Noodles 70g',
  companyName: 'Nestle',
  maximumRetailPrice: 14,
  costPrice: 11,
  priceToRetail: 14,
  currentCount: 170,
  availableCount: 168,
  hsn: '1902',
  sgst: '9',
  cgst: '9',
};

const rowsOf = (item: InventoryItem, id: 'stock' | 'prices' | 'details') =>
  (detailSections(item).find((s) => s.id === id)?.rows ?? []).map((r) => [r.label, r.value]);

describe('productView', () => {
  it('groups the batch facts into stock, prices and details, in reading order', () => {
    expect(detailSections(MAGGI).map((s) => s.title)).toEqual(['Stock', 'Prices', 'Details']);
    expect(rowsOf(MAGGI, 'stock')).toEqual([
      ['In stock', '168'],
      ['On the shelf', '170'],
      ['Low-stock alert', 'Not set'],
    ]);
    expect(rowsOf(MAGGI, 'prices')).toEqual([
      ['Selling price', '₹\u00a014.00'],
      ['MRP', '₹\u00a014.00'],
      ['Cost', '₹\u00a011.00'],
      ['GST', '18%'],
    ]);
    expect(rowsOf(MAGGI, 'details')).toEqual([
      ['Company', 'Nestle'],
      ['Barcode', '8901058851434'],
      ['HSN', '1902'],
    ]);
  });

  it('shows what the desktop details show when the server sends it', () => {
    const full: InventoryItem = {
      ...MAGGI,
      availableCount: 170,
      receivedCount: 200,
      soldCount: 30,
      thresholdCount: 20,
      unitConversions: { unit: 'BOX', factor: 10 },
      baseUnit: 'PCS',
      sellingPrice: 13,
      saleAdditionalDiscount: 2,
      location: 'Rack 3',
      description: 'Masala',
      billingMode: 'BASIC',
      purchaseDate: '2026-12-29T10:25:26Z',
    };
    expect(rowsOf(full, 'stock')).toEqual([
      ['In stock', '170'],
      ['Received', '200'],
      ['Sold', '30'],
      ['Low-stock alert', 'At 20 or less'],
      ['Pack', '1 × 10 PCS'],
    ]);
    // What a bill charges, not the PTR.
    expect(rowsOf(full, 'prices')[0]).toEqual(['Selling price', '₹\u00a013.00']);
    expect(rowsOf(full, 'prices')).toContainEqual(['Sale discount', '2%']);
    const details = rowsOf(full, 'details').map((r) => r[0]);
    expect(details).toEqual([
      'Company',
      'Barcode',
      'Location',
      'HSN',
      'Bill type',
      'Bought on',
      'Description',
    ]);
  });

  it('leaves out what the server did not send, and reads a pharmacy batch from its vertical fields', () => {
    const item: InventoryItem = {
      ...MAGGI,
      costPrice: undefined,
      barcode: null,
      verticalFields: { batchNo: 'B12', expiryDate: '2027-03-31', ingredientType: 'dairy' },
    };
    expect(rowsOf(item, 'prices').map((r) => r[0])).not.toContain('Cost');
    expect(rowsOf(item, 'details').map((r) => r[0])).not.toContain('Barcode');
    expect(rowsOf(item, 'details')).toContainEqual(['Batch', 'B12']);
    expect(rowsOf(item, 'details')).toContainEqual(['Expiry', '31\u00a0Mar\u00a02027']);
    // The shop's own fields show under the schema's label; batch and expiry are not repeated.
    const extras = [
      { key: 'batchNo', label: 'Batch Number', type: 'string', storage: 'extension' },
      { key: 'ingredientType', label: 'Ingredient Type', type: 'enum', storage: 'extension' },
      { key: 'sellDirect', label: 'Sell directly?', type: 'enum', storage: 'extension' },
    ];
    const rows = (detailSections(item, extras).find((s) => s.id === 'details')?.rows ?? []).map(
      (r) => [r.label, r.value],
    );
    expect(rows).toContainEqual(['Ingredient Type', 'dairy']);
    expect(rows.filter((r) => r[0] === 'Batch Number')).toEqual([]);
    expect(rows.map((r) => r[0])).not.toContain('Sell directly?');
  });

  it('GST is CGST + SGST; none when neither is set', () => {
    expect(gstRate({ cgst: '2.5', sgst: '2.5' })).toBe('5%');
    expect(gstRate({ cgst: '0', sgst: '0' })).toBe('0%');
    expect(gstRate({ cgst: null, sgst: null })).toBeNull();
  });

  it('short dates and stock lines', () => {
    expect(shortDate('2026-12-31T10:00:00Z')).toBe('31\u00a0Dec\u00a02026');
    expect(shortDate('soon')).toBe('soon');
    expect(stockLine({ availableCount: null, currentCount: 3 })).toBe('3 in stock');
  });

  it('says sold out and low the way the desktop does', () => {
    expect(outOfStock({ availableCount: 0, currentCount: 4 })).toBe(true);
    expect(stockWords({ availableCount: 0, currentCount: 4 })).toBe('Sold out');
    expect(lowStock({ availableCount: 8, currentCount: 8, thresholdCount: 10 })).toBe(true);
    expect(stockWords({ availableCount: 8, currentCount: 8, thresholdCount: 10 })).toBe(
      '8 in stock, low',
    );
    // No alert level: never "low".
    expect(lowStock({ availableCount: 1, currentCount: 1, thresholdCount: null })).toBe(false);
    expect(stockWords({ availableCount: 12, currentCount: 12, thresholdCount: 10 })).toBe(
      '12 in stock',
    );
  });

  it('a search row carries the desktop card’s fields in one line', () => {
    const item: InventoryItem = {
      ...MAGGI,
      batchNo: 'B7',
      expiryDate: '2027-03-31',
      location: 'Rack 3',
      maximumRetailPrice: 16,
    };
    expect(rowLine(item)).toBe(
      'Nestle\u00a0· Batch B7\u00a0· Exp\u00a031\u00a0Mar\u00a02027\u00a0· Rack 3\u00a0· 168 in stock',
    );
    expect(rowMrp(item)).toBe('MRP ₹\u00a016.00');
    // The MRP is not repeated when it is the selling price.
    expect(rowMrp(MAGGI)).toBeUndefined();
  });

  it('another batch of the product is named by its batch, expiry and stock', () => {
    expect(batchRowLabel({ ...MAGGI, batchNo: 'B7' })).toBe('Batch B7');
    expect(batchRowLabel(MAGGI)).toBe('No batch number');
    expect(batchRowLine({ ...MAGGI, expiryDate: '2027-03-31', availableCount: 0 })).toContain(
      'Sold out',
    );
  });
});
